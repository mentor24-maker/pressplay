import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClick, sameSite, saveClick, summarise, readClicks, MAX_CLICKS_PER_DAY, countsAuxButton } from "./storyClicks.js";
import { daysEnding } from "./gameEvents.js";

const A = "11111111-1111-4111-8111-111111111111";
const body = (o) => JSON.stringify({ story: 7, visitor: A, ...o });

test("only a story number and a random id are accepted, and nothing else is kept", () => {
  assert.deepEqual(parseClick(body({ source: "Fake Outlet", title: "Invented" })), { story: 7, visitor: A });
  for (const bad of [body({ story: "7" }), body({ story: 0 }), body({ story: 1.5 }), body({ story: null }), body({ visitor: "me" }), body({ visitor: 5 }), "null", "{", "", undefined, body({ pad: "x".repeat(300) })]) assert.equal(parseClick(bad), null);
});

test("another site's page cannot record", () => {
  assert.equal(sameSite("https://app.pressplay.today", "app.pressplay.today"), true);
  assert.equal(sameSite("https://evil.example", "app.pressplay.today"), false);
  assert.equal(sameSite(null, "app.pressplay.today"), false);
});

test("a click is saved in one database step, and the three outcomes and a failure are told apart", async () => {
  const rpc = (answer) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return answer; } }; };
  const ok = rpc({ data: "saved", error: null });
  assert.deepEqual(await saveClick(ok, { story: 7, visitor: A }, new Date("2026-12-28T05:00:00Z")), { ok: true });
  assert.deepEqual(ok.calls, [["save_story_click", { p_story: 7, p_visitor: A, p_day: "2026-12-27", p_max: MAX_CLICKS_PER_DAY }]]);
  assert.deepEqual(await saveClick(rpc({ data: "full", error: null }), { story: 7, visitor: A }), { ok: true, full: true });
  assert.deepEqual(await saveClick(rpc({ data: "unknown", error: null }), { story: 7, visitor: A }), { ok: true, unknown: true });
  assert.equal((await saveClick(rpc({ data: null, error: null }), { story: 7, visitor: A })).ok, false);
  assert.equal((await saveClick(rpc({ data: null, error: { message: "no" } }), { story: 7, visitor: A })).error, "no");
});

const row = (guid, source, title, day) => ({ guid, source, title, day });

test("clicks are totalled by outlet and by story, most first, and only the 30 days count", () => {
  const days = daysEnding("2026-12-27");
  const r = summarise([
    row("g1", "Denverite", "Old title", "2026-12-20"), row("g1", "Denverite", "New title", "2026-12-25"), row("g1", "Denverite", "New title", "2026-12-24"),
    row("g2", "Denverite", "Other", "2026-12-26"),
    row("g3", "Westword", "Third", "2026-12-27"),
    row("g4", "Westword", "Too old", "2026-11-01"),
  ], days);
  assert.equal(r.total, 5);
  assert.deepEqual(r.outlets, [{ outlet: "Denverite", clicks: 4, stories: 2 }, { outlet: "Westword", clicks: 1, stories: 1 }]);
  assert.deepEqual(r.stories.map((s) => [s.guid, s.clicks, s.headline, s.outlet, s.last]), [
    ["g1", 3, "New title", "Denverite", "2026-12-25"], ["g3", 1, "Third", "Westword", "2026-12-27"], ["g2", 1, "Other", "Denverite", "2026-12-26"],
  ]);
  assert.equal(r.hitLimit, false);
});

test("a day at the limit is flagged", () => {
  const days = daysEnding("2026-12-27");
  const full = Array.from({ length: MAX_CLICKS_PER_DAY }, (_, i) => row(`g${i}`, "Denverite", "t", "2026-12-27"));
  assert.equal(summarise(full, days).hitLimit, true);
  assert.equal(summarise(full.slice(1), days).hitLimit, false);
});

function fakeDb(answer) {
  return { from() {
    const call = {};
    const q = new Proxy({}, { get: (_, k) => (k === "then" ? (ok, no) => Promise.resolve(answer(call)).then(ok, no) : (...a) => { call[k] = a; return q; }) });
    return q;
  } };
}

test("the report reads every page of rows, and a failed read is an error, not zeros", async () => {
  const day = "2026-12-27", mk = (i) => row(`g${i}`, "Denverite", "t", day);
  const db = fakeDb((c) => ({ data: c.range[0] === 0 ? Array.from({ length: 1000 }, (_, i) => mk(i)) : [mk(1000)], error: null }));
  const { report } = await readClicks(db, new Date("2026-12-27T20:00:00Z"));
  assert.equal(report.total, 1001);
  assert.equal(report.hitLimit, true);
  assert.deepEqual(await readClicks(fakeDb(() => ({ data: null, error: { message: "down", code: "PGRST205" } }))), { error: "down", code: "PGRST205" });
  const empty = await readClicks(fakeDb(() => ({ data: [], error: null })));
  assert.equal(empty.report.total, 0);
});

test("a middle click counts but a right-click, which opens nothing, does not", () => {
  assert.equal(countsAuxButton(1), true);
  for (const button of [0, 2, 3, 4, undefined]) assert.equal(countsAuxButton(button), false);
});
