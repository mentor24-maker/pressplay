// The points ledger (PP-106). The database half is add_point_events and its tables in supabase/schema.sql.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RULE_KEYS, loadRules, makeAward, saveAwards } from "./points.js";

const P = "11111111-1111-1111-1111-111111111111";
const rows = [
  { key: "correct_answer", label: "Right answer", points: 10, enabled: true },
  { key: "streak_week", label: "Seven days", points: 25, enabled: false },
];
const readDb = (result) => ({ from: (t) => ({ select: async () => (t === "game_rules" ? result : { data: [], error: null }) }) });
const rpcDb = (answer) => { const calls = []; return { calls, rpc: async (name, args) => { calls.push([name, args]); return answer; } }; };

test("loadRules reads each rule by its key", async () => {
  assert.deepEqual(await loadRules(readDb({ data: rows, error: null })), {
    rules: { correct_answer: { label: "Right answer", points: 10, enabled: true }, streak_week: { label: "Seven days", points: 25, enabled: false } },
  });
});

test("a failed or empty read of the rules is an error, never a built-in default", async () => {
  assert.deepEqual(await loadRules(readDb({ data: null, error: { message: "boom" } })), { error: "boom" });
  assert.ok((await loadRules(readDb({ data: [], error: null }))).error);
  assert.ok((await loadRules(readDb({ data: null, error: null }))).error);
});

const rules = { correct_answer: { label: "x", points: 10, enabled: true } };
const base = { rule: "correct_answer", playerId: P, awardKey: "correct:1:abc:" + P, day: "2026-12-27", gameId: 1, question: "abc" };

test("makeAward takes its points from the rule, and a correction may set its own (even negative)", () => {
  assert.deepEqual(makeAward(rules, base), {
    award: { player_id: P, rule_key: "correct_answer", points: 10, game_id: 1, question: "abc", day: "2026-12-27", reason: null, staff_id: null, award_key: base.awardKey },
  });
  assert.equal(makeAward(rules, { ...base, points: -20, reason: "result was wrong", staffId: P }).award.points, -20);
});

test("makeAward refuses anything wrong, naming it", () => {
  for (const bad of [{ rule: "made_up" }, { playerId: "nope" }, { playerId: undefined }, { awardKey: "" }, { day: "12/27/2026" }, { day: undefined }, { staffId: "x" }, { points: 1.5 }, { points: "5" }, { points: null }, { day: "2026-02-30" }]) {
    assert.ok(makeAward(rules, { ...base, ...bad }).error, JSON.stringify(bad));
  }
});

test("a switched-off rule pays nothing by itself, but a correction with its own points still works", () => {
  const off = { streak_week: { label: "x", points: 25, enabled: false } };
  const a = { ...base, rule: "streak_week" };
  assert.match(makeAward(off, a).error, /switched off/);
  assert.equal(makeAward(off, { ...a, points: -25, reason: "undo" }).award.points, -25);
});

test("saveAwards sends the list to add_point_events and returns how many were new", async () => {
  const db = rpcDb({ data: 2, error: null });
  const list = [{ award_key: "a" }, { award_key: "b" }];
  assert.deepEqual(await saveAwards(db, list), { ok: true, added: 2 });
  assert.deepEqual(db.calls, [["add_point_events", { p_awards: list }]]);
});

test("saveAwards sends nothing for an empty list, and refuses a huge or malformed one", async () => {
  const db = rpcDb({ data: 0, error: null });
  assert.deepEqual(await saveAwards(db, []), { ok: true, added: 0 });
  assert.ok((await saveAwards(db, null)).error);
  assert.ok((await saveAwards(db, Array(501).fill({}))).error);
  assert.equal(db.calls.length, 0);
});

test("a database error, or an answer that makes no sense, is an error", async () => {
  assert.deepEqual(await saveAwards(rpcDb({ data: null, error: { message: "boom" } }), [{}]), { error: "boom" });
  for (const data of [null, "2", -1, 1.5]) assert.ok((await saveAwards(rpcDb({ data, error: null }), [{}, {}])).error, String(data));
  assert.ok((await saveAwards(rpcDb({ data: 5, error: null }), [{}, {}])).error, "more added than sent");
});

const sql = readFileSync(new URL("../../supabase/schema.sql", import.meta.url), "utf8");

test("the schema keeps the five tables and the function private to the server (PP-106)", () => {
  for (const table of ["point_events", "game_rules", "game_levels", "game_badges", "player_badges"]) {
    assert.match(sql, new RegExp(`alter table ${table} enable row level security;`), table);
    assert.match(sql, new RegExp(`revoke all on ${table} from anon, authenticated;`), table);
    assert.ok(!new RegExp(`create policy [^\\n]* on ${table}\\b`).test(sql), `${table} has no policy`);
  }
  assert.match(sql, /revoke all on function add_point_events\(jsonb\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function add_point_events\(jsonb\) to service_role;/);
});

test("the schema stops a player adding their own plays row, and writing the new profile columns", () => {
  assert.ok(!/create policy "insert own plays"/.test(sql));
  assert.match(sql, /revoke insert, update, delete, truncate on plays from anon, authenticated;/);
  assert.ok(!/grant\s+update[^;]*\bon\s+profiles/i.test(sql), "a player's key is granted no update on profiles at all (PP-130)");
  assert.ok(sql.lastIndexOf("revoke update on profiles from anon, authenticated;") > sql.indexOf("add column if not exists top_level"), "the revoke runs after the new columns exist");
  assert.match(sql, /create unique index if not exists profiles_display_name_unique on profiles \(lower\(btrim\(display_name\)\)\);/);
});

test("the ledger's award key is unique, and the starting rules match the plan", () => {
  assert.match(sql, /award_key\s+text not null unique/);
  assert.match(sql, /game_id\s+bigint references games\(id\) on delete set null/);
  assert.match(sql, /player_id\s+uuid not null references auth.users\(id\) on delete cascade/);
  for (const key of RULE_KEYS) assert.match(sql, new RegExp(`\\('${key}',`), key);
});
