import { test } from "node:test";
import assert from "node:assert/strict";
import { DRAFTERS, STAFF_DRAFTERS, drafterFor, runDrafter } from "./drafterCron.js";
import { FIRST_NEWSROOM } from "./newsrooms.js";
import { RUN_BUDGET_MS, CALL_LIMIT_MS } from "./localPredict.js";

const NAMES = ["local-quiz", "local-predict", "local-poll", "local-satire", "local-headline", "local-neighborhood", "daily-news-quiz"];

test("lookup: exactly the seven drafters are found by name", () => {
  assert.deepEqual(Object.keys(DRAFTERS).sort(), [...NAMES].sort());
  for (const n of NAMES) assert.equal(typeof drafterFor(n).run, "function");
});

test("lookup: an unknown name, or an object property name, is not a drafter", () => {
  for (const n of ["nope", "", "constructor", "__proto__", "toString", undefined, null, ["local-quiz"]]) assert.equal(drafterFor(n), null);
});

test("lookup: vercel.json has one entry per drafter, 12:00 to 12:30 UTC, five minutes apart", async () => {
  const { readFile } = await import("node:fs/promises");
  const { crons } = JSON.parse(await readFile(new URL("../../vercel.json", import.meta.url), "utf8"));
  const mine = crons.filter((c) => c.path.startsWith("/api/cron/drafters/"));
  assert.deepEqual(mine.map((c) => c.path.split("/").pop()), NAMES);
  assert.deepEqual(mine.map((c) => c.schedule), NAMES.map((_, i) => `${i * 5} 12 * * *`));
  assert.ok(crons.some((c) => c.path === "/api/cron/ingest") && crons.some((c) => c.path === "/api/cron/fact-sheets"));
});

test("budget: the predictions budget leaves room for a whole call inside the route's 300 s", () => {
  assert.ok(RUN_BUDGET_MS + 10_000 <= 300_000);
  assert.ok(CALL_LIMIT_MS < RUN_BUDGET_MS);
});

test("run: no database is a failure that says so", async () => {
  const r = await runDrafter("local-quiz", null);
  assert.equal(r.ok, false);
  assert.match(r.report, /no database/);
});

test("run: a drafter that is off (no Anthropic key) fails loudly, one that throws is caught", async () => {
  const keep = DRAFTERS["local-poll"];
  try {
    DRAFTERS["local-poll"] = { run: async () => ({ off: "no ANTHROPIC_API_KEY is set", errors: [] }), line: () => "x" };
    const off = await runDrafter("local-poll", {}, { newsroomId: FIRST_NEWSROOM });
    assert.equal(off.ok, false);
    assert.match(off.report, /no ANTHROPIC_API_KEY/);
    DRAFTERS["local-poll"] = { run: async () => { throw new Error("boom"); }, line: () => "x" };
    const bad = await runDrafter("local-poll", {}, { newsroomId: FIRST_NEWSROOM });
    assert.equal(bad.ok, false);
    assert.deepEqual(bad.errors, ["Error: boom"]);
  } finally { DRAFTERS["local-poll"] = keep; }
});

test("run: a drafter that already drafted today is ok", async () => {
  const keep = DRAFTERS["local-poll"];
  try {
    DRAFTERS["local-poll"] = { run: async () => ({ off: null, failed: null, errors: [] }), line: () => "already drafted today" };
    const r = await runDrafter("local-poll", {}, { newsroomId: FIRST_NEWSROOM });
    assert.deepEqual(r, { ok: true, capped: false, report: "already drafted today", errors: [] });
  } finally { DRAFTERS["local-poll"] = keep; }
});

test("capped: a run stopped by the monthly cap is not ok (PP-67)", async () => {
  const saved = DRAFTERS["local-poll"].run;
  DRAFTERS["local-poll"].run = async () => ({ off: null, failed: null, capped: { month: "2026-12", spent: 10, cap: 10 }, errors: [] });
  try {
    const r = await runDrafter("local-poll", {}, { newsroomId: FIRST_NEWSROOM });
    assert.equal(r.ok, false);
  } finally { DRAFTERS["local-poll"].run = saved; }
});

test("staff drafters: exactly the four playable games, each a real drafter with a label", () => {
  assert.deepEqual(STAFF_DRAFTERS.map((d) => d.name), ["daily-news-quiz", "local-predict", "local-quiz", "local-satire"]);
  for (const d of STAFF_DRAFTERS) { assert.ok(drafterFor(d.name)); assert.ok(d.label); }
});
