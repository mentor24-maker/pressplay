/**
 * PressPlay Today — the points ledger (PP-106).
 *
 * Every award is one row in `point_events` (supabase/schema.sql); a total is the
 * sum of a player's rows. What each kind of award is worth lives in `game_rules`,
 * found by its fixed key, never by its label. This file reads the rules and saves
 * awards, nothing more: it decides nothing about who earned what, and nothing
 * calls it yet. Server only (the tables allow no other key).
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */

/** The rules the database starts with, by key. Only the keys: their points are read from the database. */
export const RULE_KEYS = Object.freeze(["correct_answer", "finish_round", "perfect_round", "correct_prediction", "streak_week"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_AWARDS = 500;

/** True for a day that exists on the calendar (2026-02-30 does not). */
function isRealDay(day) {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/**
 * The rules as { rules: { [key]: { label, points, enabled } } }, or { error }.
 * A failed or empty read is an error: a built-in number would let a broken
 * database quietly change every score.
 */
export async function loadRules(supabase) {
  const { data, error } = await supabase.from("game_rules").select("key,label,points,enabled");
  if (error) return { error: error.message || "the points rules could not be read" };
  if (!Array.isArray(data) || data.length === 0) return { error: "the points rules could not be read" };
  const rules = {};
  for (const row of data) rules[row.key] = { label: row.label, points: row.points, enabled: row.enabled === true };
  return { rules };
}

/**
 * One award as the database function takes it, or { error } for anything wrong.
 * `points` comes from the rule; pass `points` to override it (a staff correction).
 * `awardKey` is what stops the same award being given twice, so it must name
 * everything that makes it the same award, e.g. `correct:<game>:<question>:<player>`.
 */
export function makeAward(rules, { rule, playerId, awardKey, day, gameId = null, question = null, reason = null, staffId = null, points }) {
  const found = rules?.[rule];
  if (!found) return { error: `no points rule named ${rule}` };
  if (!UUID.test(playerId ?? "")) return { error: "an award needs a player" };
  if (typeof awardKey !== "string" || awardKey === "") return { error: "an award needs an award key" };
  if (typeof day !== "string" || !DAY.test(day) || !isRealDay(day)) return { error: "an award needs its Mountain-time day, like 2026-12-27" };
  if (staffId !== null && !UUID.test(staffId)) return { error: "the staff id is not valid" };
  // Only a missing `points` takes the rule's value; an empty (null) one is refused below.
  // A switched-off rule pays nothing on its own, but a correction that sets its own points still works.
  if (points === undefined && found.enabled !== true) return { error: `the points rule ${rule} is switched off` };
  const value = points === undefined ? found.points : points;
  if (!Number.isSafeInteger(value)) return { error: "an award's points must be a whole number" };
  return { award: { player_id: playerId, rule_key: rule, points: value, game_id: gameId, question, day, reason, staff_id: staffId, award_key: awardKey } };
}

/**
 * Saves a list of awards in one step and returns { ok: true, added }: how many
 * were new. An award already given (same award key) is skipped, so sending a
 * list twice adds its points once. A list the database refuses adds nothing:
 * that includes one award for a player removed a moment earlier, so the caller
 * must send awards only for players that still exist (or retry without them).
 */
export async function saveAwards(supabase, awards) {
  if (!Array.isArray(awards) || awards.length > MAX_AWARDS) return { error: `send between 0 and ${MAX_AWARDS} awards at a time` };
  if (awards.length === 0) return { ok: true, added: 0 };
  const { data, error } = await supabase.rpc("add_point_events", { p_awards: awards });
  if (error) return { error: error.message };
  if (!Number.isInteger(data) || data < 0 || data > awards.length) return { error: "the database gave no clear answer" };
  return { ok: true, added: data };
}
