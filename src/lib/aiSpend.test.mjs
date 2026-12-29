import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { MONTHLY_CAP_USD, monthOf, spentThisMonth, bookSpend, settleSpend } from "./aiSpend.js";

/** A tiny in-memory ai_spend table with just the query shapes aiSpend.js uses. */
function fakeDb({ rows = [], insertError = null, updateError = null, dropInsert = false, dropUpdate = false } = {}) {
  const t = rows.map((r) => ({ ...r }));
  let nextId = t.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  const from = (table) => {
    assert.equal(table, "ai_spend");
    return {
      insert: (batch) => ({
        select: async () => {
          if (insertError !== null) return { data: null, error: { message: insertError } };
          if (dropInsert) return { data: [], error: null };
          const made = batch.map((b) => ({ ...b, id: nextId++ }));
          t.push(...made);
          return { data: made.map((m) => ({ id: m.id })), error: null };
        },
      }),
      update: (patch) => ({
        eq: (_col, id) => ({
          select: async () => {
            if (updateError !== null) return { data: null, error: { message: updateError } };
            if (dropUpdate) return { data: [], error: null };
            const row = t.find((r) => r.id === id);
            Object.assign(row, patch);
            return { data: [{ id: row.id, outcome: row.outcome }], error: null };
          },
        }),
      }),
      select: () => {
        const filters = [];
        const q = {
          eq: (c, v) => { filters.push([c, v]); return q; },
          order: () => q,
          range: async (a, b) => ({ data: t.filter((r) => filters.every(([c, v]) => r[c] === v)).slice(a, b + 1), error: null }),
        };
        return q;
      },
    };
  };
  return { from, t };
}

const NOW = Date.UTC(2026, 11, 15);

test("the month rule is UTC year and month", () => {
  assert.equal(monthOf(NOW), "2026-12");
  assert.equal(monthOf(Date.UTC(2026, 0, 31, 23, 59)), "2026-01");
});

test("the cap is ten dollars", () => assert.equal(MONTHLY_CAP_USD, 10));

test("a settled call counts at its real cost, an unsettled one at its booking, and other months not at all", async () => {
  const db = fakeDb({ rows: [
    { id: 1, newsroom_id: 1, month: "2026-12", reserved_usd: 3, cost_usd: 0.5 },
    { id: 2, newsroom_id: 1, month: "2026-12", reserved_usd: 2, cost_usd: null },
    { id: 3, newsroom_id: 1, month: "2026-12", reserved_usd: 4, cost_usd: 0 },
    { id: 4, newsroom_id: 1, month: "2026-11", reserved_usd: 9, cost_usd: 9 },
  ] });
  assert.equal(await spentThisMonth(db, 1, NOW), 2.5);
});

test("the month's total is read in pages, so more than 1,000 rows are all counted", async () => {
  const rows = Array.from({ length: 1500 }, (_, i) => ({ id: i + 1, newsroom_id: 1, month: "2026-12", reserved_usd: 0.001, cost_usd: null }));
  assert.equal(Math.round((await spentThisMonth(fakeDb({ rows }), 1, NOW)) * 1000) / 1000, 1.5);
});

test("a booking comes back with its id and is in the month's total at once", async () => {
  const db = fakeDb();
  const booked = await bookSpend(db, 1, { month: "2026-12", purpose: "x", reserved_usd: 1.25, outcome: "booked" });
  assert.equal(booked.id, 1);
  assert.equal(booked.error, undefined);
  assert.equal(await spentThisMonth(db, 1, NOW), 1.25);
});

test("a booking that errors or does not come back says so", async () => {
  assert.deepEqual(await bookSpend(fakeDb({ insertError: "boom" }), 1, {}), { error: "boom" });
  assert.deepEqual(await bookSpend(fakeDb({ dropInsert: true }), 1, {}), { error: "the booking did not come back" });
});

test("a booking that errors with an empty or missing message still says it failed", async () => {
  const empty = await bookSpend(fakeDb({ insertError: "" }), 1, {});
  assert.ok(empty.error && !("id" in empty));
  const noMsg = { from: () => ({ insert: () => ({ select: async () => ({ data: null, error: {} }) }) }) };
  const r = await bookSpend(noMsg, 1, {});
  assert.ok(r.error && !("id" in r));
});

test("a settle that errors with an empty message still reports a problem", async () => {
  const bad = fakeDb({ rows: [{ id: 1, newsroom_id: 1, month: "2026-12", reserved_usd: 5, cost_usd: null, outcome: "booked" }], updateError: "" });
  assert.ok(await settleSpend(bad, 1, { cost_usd: 0, outcome: "over_cap" }));
});

test("settling replaces the booking with the real cost", async () => {
  const db = fakeDb();
  const { id } = await bookSpend(db, 1, { month: "2026-12", reserved_usd: 5, outcome: "booked" });
  assert.equal(await settleSpend(db, id, { cost_usd: 0.4, outcome: "written" }), null);
  assert.equal(await spentThisMonth(db, 1, NOW), 0.4);
});

test("a settle with no cost keeps the worst-case booking counting", async () => {
  const db = fakeDb();
  const { id } = await bookSpend(db, 1, { month: "2026-12", reserved_usd: 5, outcome: "booked" });
  assert.equal(await settleSpend(db, id, { outcome: "no_answer" }), null);
  assert.equal(await spentThisMonth(db, 1, NOW), 5);
});

test("a settle that errors or does not stick says why, and the booking still counts", async () => {
  const bad = fakeDb({ rows: [{ id: 1, newsroom_id: 1, month: "2026-12", reserved_usd: 5, cost_usd: null, outcome: "booked" }], updateError: "nope" });
  assert.equal(await settleSpend(bad, 1, { cost_usd: 0, outcome: "over_cap" }), "nope; its worst-case booking still counts");
  const lost = fakeDb({ rows: [{ id: 1, newsroom_id: 1, month: "2026-12", reserved_usd: 5, cost_usd: null, outcome: "booked" }], dropUpdate: true });
  assert.equal(await settleSpend(lost, 1, { cost_usd: 0, outcome: "over_cap" }), "the change did not stick; its worst-case booking still counts");
  assert.equal(await spentThisMonth(lost, 1, NOW), 5);
});

test("one newsroom's spending never changes another's total (PP-135)", async () => {
  const db = fakeDb({ rows: [
    { id: 1, newsroom_id: 1, month: "2026-12", reserved_usd: 9, cost_usd: 9 },
    { id: 2, newsroom_id: 2, month: "2026-12", reserved_usd: 1, cost_usd: 1 },
  ] });
  assert.equal(await spentThisMonth(db, 1, NOW), 9);
  assert.equal(await spentThisMonth(db, 2, NOW), 1);
  await bookSpend(db, 2, { month: "2026-12", purpose: "x", reserved_usd: 2, outcome: "booked" });
  assert.equal(await spentThisMonth(db, 1, NOW), 9, "newsroom 1 is unchanged");
  assert.equal(await spentThisMonth(db, 2, NOW), 3);
});

test("one newsroom at its cap makes no call while the other's goes ahead (PP-135)", async () => {
  const db = fakeDb({ rows: [{ id: 1, newsroom_id: 1, month: "2026-12", reserved_usd: 10, cost_usd: 10 }] });
  const mayCall = async (newsroomId) => {
    const booked = await bookSpend(db, newsroomId, { month: "2026-12", purpose: "x", reserved_usd: 0.5, outcome: "booked" });
    const over = (await spentThisMonth(db, newsroomId, NOW)) > MONTHLY_CAP_USD;
    await settleSpend(db, booked.id, over ? { cost_usd: 0, outcome: "over_cap" } : { cost_usd: 0.4, outcome: "written" });
    return !over;
  };
  assert.equal(await mayCall(1), false);
  assert.equal(await mayCall(2), true);
});

test("every booking carries its newsroom, and leaving it out is an error, never newsroom 1 (PP-135)", async () => {
  const db = fakeDb();
  await bookSpend(db, 3, { month: "2026-12", reserved_usd: 1, outcome: "booked" });
  assert.equal(db.t[0].newsroom_id, 3);
  for (const bad of [undefined, null, 0, -1, "1", 1.5]) {
    await assert.rejects(() => bookSpend(db, bad, { month: "2026-12", reserved_usd: 1 }), /no newsroom/);
    await assert.rejects(() => spentThisMonth(db, bad, NOW), /no newsroom/);
  }
  assert.equal(db.t.length, 1, "nothing was booked by the refused calls");
});

test("no file in src/ but aiSpend.js writes to ai_spend", () => {
  const src = fileURLToPath(new URL("..", import.meta.url));
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|jsx|mjs|cjs|ts|tsx)$/.test(name) && !/\.test\./.test(name)) files.push(p);
    }
  };
  walk(src);
  // A write is any insert, update, upsert or delete chained within a few lines of an `ai_spend` table name.
  const writes = /ai_spend["'`][\s\S]{0,200}?\.(insert|update|upsert|delete)\(/;
  const offenders = files
    .map((p) => relative(src, p))
    .filter((rel) => rel !== "lib/aiSpend.js")
    .filter((rel) => writes.test(readFileSync(join(src, rel), "utf8")));
  assert.deepEqual(offenders, []);
});

test("every spentThisMonth and bookSpend call in src/ and scripts/ names a newsroom", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) { if (name !== "node_modules") walk(p); }
      else if (/\.(js|jsx|mjs|cjs|ts|tsx)$/.test(name) && !/\.test\./.test(name)) files.push(p);
    }
  };
  walk(join(root, "src"));
  walk(join(root, "scripts"));
  const call = /\b(spentThisMonth|bookSpend)\(\s*([^,)]*)(?:,\s*([^,)]*))?/g;
  const offenders = [];
  for (const p of files) {
    const text = readFileSync(p, "utf8");
    for (const m of text.matchAll(call)) {
      // Skip the function definitions themselves.
      if (/export\s+async\s+function\s+$/.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
      if (!/newsroom/i.test(m[3] || "")) offenders.push(`${relative(root, p)}: ${m[0]}`);
    }
  }
  assert.deepEqual(offenders, []);
});
