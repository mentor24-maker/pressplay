import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEvent, sameSite, saveEvent, summarise, readReport, daysEnding, mountainDay, EXAMPLE_REPORT, MAX_EVENTS_PER_DAY } from "./gameEvents.js";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222", C = "33333333-3333-4333-8333-333333333333";
const body = (o) => JSON.stringify({ game: "courier-quiz", kind: "start", visitor: A, ...o });

test("only a known game, a known kind and a random id are accepted, and nothing else is kept", () => {
  assert.deepEqual(parseEvent(body({ email: "x@example.com" })), { game: "courier-quiz", kind: "start", visitor: A });
  for (const bad of [body({ game: "other" }), body({ kind: "win" }), body({ visitor: "me" }), body({ visitor: 5 }), "null", "{", "", undefined, body({ pad: "x".repeat(400) })]) assert.equal(parseEvent(bad), null);
});

test("another site's page cannot record", () => {
  assert.equal(sameSite("https://app.pressplay.today", "app.pressplay.today"), true);
  assert.equal(sameSite("https://evil.example", "app.pressplay.today"), false);
  assert.equal(sameSite(null, "app.pressplay.today"), false);
});

test("days follow Mountain time, and the report covers 30 of them", () => {
  assert.equal(mountainDay(new Date("2026-12-28T05:00:00Z")), "2026-12-27");
  const days = daysEnding("2027-01-02");
  assert.equal(days.length, 30);
  assert.equal(days[0], "2026-12-04");
  assert.equal(days.at(-1), "2027-01-02");
});

test("people are counted once, and coming back means playing on another day", () => {
  const days = daysEnding("2026-12-27", 3);
  const r = summarise([
    { visitor: A, kind: "view", day: "2026-12-26" }, { visitor: A, kind: "start", day: "2026-12-26" }, { visitor: A, kind: "finish", day: "2026-12-26" },
    { visitor: A, kind: "start", day: "2026-12-27" }, { visitor: A, kind: "story", day: "2026-12-27" },
    { visitor: B, kind: "view", day: "2026-12-26" }, { visitor: B, kind: "view", day: "2026-12-27" }, { visitor: B, kind: "start", day: "2026-12-27" },
    { visitor: C, kind: "view", day: "2026-12-27" }, { visitor: C, kind: "start", day: "2026-11-01" },
  ], days);
  assert.deepEqual({ ...r, daily: r.daily.map((d) => d.players) }, { readers: 3, players: 2, finished: 1, cameBack: 1, toStory: 1, daily: [0, 1, 2], hitLimit: false });
});

/** Just enough of the database client: every step returns itself, and awaiting gives `answer(call)`. */
function fakeDb(answer) {
  const calls = [];
  return { calls, from() {
    const call = {}; calls.push(call);
    const q = new Proxy({}, { get: (_, k) => (k === "then" ? (ok, no) => Promise.resolve(answer(call)).then(ok, no) : (...a) => { call[k] = a; return q; }) });
    return q;
  } };
}
const event = { game: "courier-quiz", kind: "start", visitor: A };

test("an event is saved in one database step, stops at the day's limit, and a failure is reported", async () => {
  const rpc = (answer) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return answer; } }; };
  const ok = rpc({ data: "saved", error: null });
  assert.deepEqual(await saveEvent(ok, event, new Date("2026-12-28T05:00:00Z")), { ok: true });
  assert.deepEqual(ok.calls, [["save_game_event", { p_game: "courier-quiz", p_visitor: A, p_kind: "start", p_day: "2026-12-27", p_max: MAX_EVENTS_PER_DAY }]]);
  assert.deepEqual(await saveEvent(rpc({ data: "full", error: null }), event), { ok: true, full: true });
  assert.equal((await saveEvent(rpc({ data: null, error: null }), event)).ok, false);
  assert.equal((await saveEvent(rpc({ data: null, error: { message: "no" } }), event)).error, "no");
});

test("a finish or story link with no start in the window is not counted", () => {
  const days = daysEnding("2026-12-27", 2);
  const r = summarise([{ visitor: A, kind: "finish", day: "2026-12-27" }, { visitor: A, kind: "story", day: "2026-12-27" }, { visitor: B, kind: "start", day: "2026-12-27" }, { visitor: B, kind: "finish", day: "2026-12-27" }], days);
  assert.deepEqual({ players: r.players, finished: r.finished, toStory: r.toStory }, { players: 1, finished: 1, toStory: 0 });
});

test("the report reads every page of rows, and a failed read is an error, not zeros", async () => {
  const day = "2026-12-27", row = (i) => ({ visitor: `v${i}`, kind: "start", day });
  const db = fakeDb((c) => ({ data: c.range[0] === 0 ? Array.from({ length: 1000 }, (_, i) => row(i)) : [row(1000)], error: null }));
  const { report } = await readReport(db, "courier-quiz", new Date("2026-12-27T20:00:00Z"));
  assert.equal(report.players, 1001);
  assert.equal(report.hitLimit, true);
  assert.deepEqual(await readReport(fakeDb(() => ({ data: null, error: { message: "down" } })), "courier-quiz"), { error: "down" });
});

test("the example month adds up", () => {
  const e = EXAMPLE_REPORT, playerDays = e.daily.reduce((n, d) => n + d.players, 0);
  assert.equal(e.daily.length, 30);
  assert.ok(e.readers > e.players && e.players > e.finished && e.players > e.cameBack && e.players > e.toStory);
  assert.ok(playerDays >= e.players + e.cameBack, "returning players need at least one more day each");
});
