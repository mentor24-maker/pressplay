import { test } from "node:test";
import assert from "node:assert/strict";
import { DRAFTER_NAMES, RETENTION_DAYS, firstErrorLine, runRow, retentionCutoff, recordRun, latestPerDrafter, outcomeLabel, readDrafterRuns } from "./drafterRuns.js";
import { DRAFTERS } from "./drafterCron.js";

const NOW = Date.parse("2026-12-20T12:00:00Z");

test("DRAFTER_NAMES matches the drafters the timer runs", () => {
  assert.deepEqual([...DRAFTER_NAMES].sort(), Object.keys(DRAFTERS).sort());
});

test("runRow: ok, capped and failed outcomes", () => {
  assert.equal(runRow("local-quiz", { ok: true, report: "Local quiz: drafted game 12", errors: [] }, { newsroomId: 1, now: NOW }).outcome, "ok");
  const capped = runRow("local-quiz", { ok: false, capped: true, report: "STOPPED, cap", errors: [] }, { newsroomId: 1, now: NOW });
  assert.equal(capped.outcome, "capped");
  const failed = runRow("local-poll", { ok: false, report: "x", errors: ["Error: boom\nstack line"] }, { newsroomId: 1, now: NOW });
  assert.equal(failed.outcome, "failed");
  assert.equal(failed.error, "Error: boom");
  assert.equal(failed.ran_at, "2026-12-20T12:00:00.000Z");
  assert.equal(runRow("a", { ok: true, report: "r", errors: ["ignored"] }, { newsroomId: 1, now: NOW }).error, null);
});

test("firstErrorLine: first line only, cut short", () => {
  assert.equal(firstErrorLine([]), "");
  assert.equal(firstErrorLine(["a\nb"]), "a");
  assert.equal(firstErrorLine(["x".repeat(500)]).length, 300);
});

test("retentionCutoff is 30 days back", () => {
  assert.equal(RETENTION_DAYS, 30);
  assert.equal(retentionCutoff(NOW), "2026-11-20T12:00:00.000Z");
});

function fakeDb({ insertError, deleteError } = {}) {
  const calls = [];
  return {
    calls,
    from: (t) => ({
      insert: async (row) => { calls.push(["insert", t, row]); return { error: insertError }; },
      delete: () => ({ lt: async (col, v) => { calls.push(["delete", t, col, v]); return { error: deleteError }; } }),
    }),
  };
}

test("recordRun writes the row and deletes records older than 30 days", async () => {
  const db = fakeDb();
  const res = await recordRun(db, "local-poll", { ok: true, report: "r", errors: [] }, { newsroomId: 1, now: NOW });
  assert.deepEqual(res, {});
  assert.equal(db.calls[0][0], "insert");
  assert.deepEqual(db.calls[1], ["delete", "drafter_runs", "ran_at", "2026-11-20T12:00:00.000Z"]);
});

test("recordRun says so when the write or the clean-up fails", async () => {
  const a = await recordRun(fakeDb({ insertError: { message: "no table" } }), "x", { ok: true }, { newsroomId: 1, now: NOW });
  assert.match(a.error, /could not record this run: no table/);
  const b = await recordRun(fakeDb({ deleteError: { message: "denied" } }), "x", { ok: true }, { newsroomId: 1, now: NOW });
  assert.match(b.error, /could not delete old run records: denied/);
  const throwing = { from: () => { throw new Error("down"); } };
  assert.match((await recordRun(throwing, "x", { ok: true }, { newsroomId: 1, now: NOW })).error, /down/);
});

test("latestPerDrafter: newest per drafter, and 'has not run' for the rest", () => {
  const lines = latestPerDrafter([
    { drafter: "local-quiz", ran_at: "2026-12-20T12:00:00Z", outcome: "failed", summary: "s", error: "boom" },
    { drafter: "local-quiz", ran_at: "2026-12-20T11:00:00Z", outcome: "ok", summary: "old", error: null },
  ]);
  assert.equal(lines.length, 7);
  assert.equal(lines[0].outcome, "failed");
  assert.equal(lines[0].error, "boom");
  assert.equal(lines[1].ranAt, null);
  assert.equal(outcomeLabel(lines[1].outcome), "has not run today");
  assert.equal(outcomeLabel("failed"), "FAILED");
  assert.match(outcomeLabel("capped"), /cap/);
});

test("a drafter that is switched off (no errors, only a report) still shows its reason", () => {
  const row = runRow("local-quiz", { ok: false, report: "no ANTHROPIC_API_KEY is set", errors: [] }, { newsroomId: 1, now: NOW });
  assert.equal(row.outcome, "failed");
  assert.equal(row.error, "no ANTHROPIC_API_KEY is set");
});

test("outcomeLabel: the cap comes from the caller, and an unknown word is not 'has not run today'", () => {
  assert.match(outcomeLabel("capped", 25), /\$25/);
  assert.equal(outcomeLabel("weird"), "weird");
  assert.equal(outcomeLabel(null), "has not run today");
});

test("a failed run renders as a FAILED line with its error (PR evidence)", () => {
  const [line] = latestPerDrafter([{ drafter: "local-quiz", ran_at: "2026-12-20T12:00:00Z", outcome: "failed", summary: "s", error: "no ANTHROPIC_API_KEY is set" }], ["local-quiz"]);
  const shown = `${outcomeLabel(line.outcome)}: ${line.error}`;
  console.log("RENDERED:", shown);
  assert.equal(shown, "FAILED: no ANTHROPIC_API_KEY is set");
});

test("each record names its newsroom, and a record that names none is refused (PP-137)", async () => {
  assert.equal(runRow("local-quiz", { ok: true, report: "r", errors: [] }, { newsroomId: 2, now: NOW }).newsroom_id, 2);
  assert.throws(() => runRow("local-quiz", { ok: true }, { now: NOW }), /no newsroom was named/);
  const db = fakeDb();
  const res = await recordRun(db, "local-quiz", { ok: true, report: "r", errors: [] }, { now: NOW });
  assert.match(res.error, /no newsroom was named/);
  assert.equal(db.calls.filter((c) => c[0] === "insert").length, 0, "nothing was written");
  await recordRun(db, "local-quiz", { ok: true, report: "r", errors: [] }, { newsroomId: 2, now: NOW });
  assert.equal(db.calls.find((c) => c[0] === "insert")[2].newsroom_id, 2);
});

test("the dashboard reads one newsroom's records only (PP-137)", async () => {
  const rows = [
    { drafter: "local-quiz", newsroom_id: 1, ran_at: "2026-12-20T12:00:00Z", outcome: "ok", summary: "one", error: null },
    { drafter: "local-quiz", newsroom_id: 2, ran_at: "2026-12-20T12:05:00Z", outcome: "failed", summary: "two", error: "x" },
  ];
  const filters = [];
  const db = { from: () => { const b = { select: () => b, eq: (c, v) => { filters.push([c, v]); return b; }, gte: () => b, order: () => b, limit: async () => ({ data: rows.filter((r) => filters.every(([c, v]) => r[c] === v)), error: null }) }; return b; } };
  const two = await readDrafterRuns(db, 2, new Date("2026-12-20T18:00:00Z"));
  assert.equal(two.lines.find((l) => l.drafter === "local-quiz").summary, "two");
  const none = await readDrafterRuns(db, undefined, new Date("2026-12-20T18:00:00Z"));
  assert.match(none.error.message, /no newsroom was named/);
});
