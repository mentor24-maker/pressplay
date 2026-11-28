import { test } from "node:test";
import assert from "node:assert/strict";
import { cronRefusal } from "./cronAuth.js";

// A made-up value: no real secret belongs in a test.
const SECRET = "made-up-test-secret";
const WHY = "ingestion does not run unprotected";

test("refuses with 503 when CRON_SECRET is not set", () => {
  const r = cronRefusal(undefined, `Bearer ${SECRET}`, WHY);
  assert.equal(r.status, 503);
  assert.equal(r.body.error, "CRON_SECRET is not set: ingestion does not run unprotected");
});

test("refuses with 503 when CRON_SECRET is an empty string", () => {
  const r = cronRefusal("", "Bearer ", WHY);
  assert.equal(r.status, 503);
  assert.match(r.body.error, /CRON_SECRET/);
});

test("refuses with 401 when the Authorization header is missing", () => {
  assert.deepEqual(cronRefusal(SECRET, null, WHY), { status: 401, body: { error: "unauthorized" } });
});

test("refuses with 401 when the Authorization header is wrong", () => {
  assert.deepEqual(cronRefusal(SECRET, "Bearer wrong", WHY), { status: 401, body: { error: "unauthorized" } });
  assert.deepEqual(cronRefusal(SECRET, SECRET, WHY), { status: 401, body: { error: "unauthorized" } });
});

test("allows the request when the header carries the right password", () => {
  assert.equal(cronRefusal(SECRET, `Bearer ${SECRET}`, WHY), null);
});
