// A player's level and the highest level kept for them (PP-128).
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelFor, levelProgress, readTotals, raiseTopLevels } from "./playerLevel.js";

const LADDER = [
  { id: 1, name: "Newcomer", min_points: 0 },
  { id: 2, name: "Headline Reader", min_points: 50 },
  { id: 3, name: "Page Turner", min_points: 200 },
];

test("levelFor: 0, exactly on a start, and above the top", () => {
  assert.equal(levelFor(0, LADDER).id, 1);
  assert.equal(levelFor(49, LADDER).id, 1);
  assert.equal(levelFor(50, LADDER).id, 2);
  assert.equal(levelFor(100000, LADDER).id, 3);
  assert.equal(levelFor(-5, LADDER), null, "a negative total has reached no level");
  assert.equal(levelFor(10, []), null);
});

test("levelProgress: the bar at 0, on a level's start, and at the top (which has no next one)", () => {
  const zero = levelProgress(0, LADDER);
  assert.deepEqual([zero.level.id, zero.next.id, zero.into, zero.span, zero.percent, zero.toNext], [1, 2, 0, 50, 0, 50]);
  const start = levelProgress(50, LADDER);
  assert.deepEqual([start.level.id, start.next.id, start.into, start.percent, start.toNext], [2, 3, 0, 0, 150]);
  const mid = levelProgress(125, LADDER);
  assert.deepEqual([mid.level.id, mid.percent, mid.toNext], [2, 50, 75]);
  const top = levelProgress(500, LADDER);
  assert.deepEqual([top.level.id, top.next, top.percent, top.toNext, top.top], [3, null, 100, 0, true]);
  assert.equal(levelProgress(5, []), null);
});

test("levelProgress shows the higher of the saved level and the earned one", () => {
  const kept = levelProgress(10, LADDER, 3); // total fell back after a correction; the level reached stays
  assert.equal(kept.level.id, 3);
  assert.equal(kept.percent, 100);
  assert.equal(kept.into, 0);
  assert.equal(levelProgress(300, LADDER, 1).level.id, 3, "a saved level lower than the earned one never holds it down");
  assert.equal(levelProgress(300, LADDER, 999).level.id, 3, "a saved level that is not on the ladder is ignored");
});

// A tiny in-memory database for point_events, game_levels and profiles.
function fakeDb({ events = [], profiles = {}, levels = LADDER, failUpdate = false, pageSize = 1000 }) {
  const updates = [];
  const db = {
    updates, profiles,
    from(table) {
      const q = { table, filters: [], range: null };
      const api = {
        select: () => api,
        order: () => api,
        in: (col, values) => { q.filters.push((r) => values.includes(r[col])); return api; },
        eq: (col, value) => { q.eq = [col, value]; return api; },
        or: (text) => { q.or = text; return api; },
        update: (values) => { q.update = values; return api; },
        range: (from, to) => { q.range = [from, to]; return api; },
        then: (resolve) => {
          if (table === "game_levels") return resolve({ data: levels, error: null });
          if (table === "point_events") {
            const rows = events.filter((r) => q.filters.every((f) => f(r)));
            const [from, to] = q.range ?? [0, rows.length];
            return resolve({ data: rows.slice(from, Math.min(to + 1, from + pageSize)), error: null });
          }
          if (q.update) {
            if (failUpdate) return resolve({ data: null, error: { message: "down" } });
            const held = profiles[q.eq[1]]?.top_level ?? null;
            const allowed = q.or.split(",").some((part) => part === "top_level.is.null" ? held === null : part.slice("top_level.in.(".length, -1).split(",").map(Number).includes(held));
            if (!profiles[q.eq[1]] || !allowed) return resolve({ data: [], error: null });
            profiles[q.eq[1]].top_level = q.update.top_level;
            updates.push([q.eq[1], q.update.top_level]);
            return resolve({ data: [{ id: q.eq[1] }], error: null });
          }
          const rows = Object.entries(profiles).filter(([id]) => q.filters.every((f) => f({ id }))).map(([id, p]) => ({ id, top_level: p.top_level ?? null }));
          return resolve({ data: rows, error: null });
        },
      };
      return api;
    },
  };
  return db;
}

test("readTotals adds negative rows and reads past 1,000 rows", async () => {
  const events = Array.from({ length: 2500 }, () => ({ player_id: "a", points: 1 }));
  events.push({ player_id: "a", points: -20 }, { player_id: "b", points: 7 });
  const { totals } = await readTotals(fakeDb({ events }), ["a", "b", "c"]);
  assert.deepEqual([totals.get("a"), totals.get("b"), totals.get("c")], [2480, 7, 0]);
});

test("raiseTopLevels raises the saved level when the total reaches a higher one", async () => {
  const db = fakeDb({ events: [{ player_id: "a", points: 60 }], profiles: { a: { top_level: null } } });
  assert.deepEqual(await raiseTopLevels(db, ["a"]), { ok: true, raised: 1 });
  assert.equal(db.profiles.a.top_level, 2);
});

test("raiseTopLevels never lowers a level, even after a correction took points back", async () => {
  const db = fakeDb({ events: [{ player_id: "a", points: 300 }, { player_id: "a", points: -280 }], profiles: { a: { top_level: 3 } } });
  assert.deepEqual(await raiseTopLevels(db, ["a"]), { ok: true, raised: 0 });
  assert.equal(db.profiles.a.top_level, 3);
  assert.deepEqual(db.updates, []);
});

test("raiseTopLevels only replaces a lower level: a racing write for a lower one changes nothing", async () => {
  const db = fakeDb({ events: [{ player_id: "a", points: 60 }], profiles: { a: { top_level: 3 } } });
  // Another run already saved level 3; this one believes 2 is the target and its guarded write must not apply.
  const { saveTopLevel } = await import("./playerLevel.js");
  const r = await saveTopLevel(db, "a", LADDER[1], LADDER);
  assert.deepEqual(r.data, []);
  assert.equal(db.profiles.a.top_level, 3);
});

test("raiseTopLevels skips an account with no profile, and says so when a write fails; it never throws", async () => {
  const none = fakeDb({ events: [{ player_id: "staff", points: 500 }], profiles: {} });
  assert.deepEqual(await raiseTopLevels(none, ["staff"]), { ok: true, raised: 0 });
  const failing = fakeDb({ events: [{ player_id: "a", points: 60 }], profiles: { a: { top_level: null } }, failUpdate: true });
  assert.ok((await raiseTopLevels(failing, ["a"])).error);
  assert.ok((await raiseTopLevels({ from: () => { throw new Error("down"); } }, ["a"])).error);
  assert.deepEqual(await raiseTopLevels(none, []), { ok: true, raised: 0 });
});
