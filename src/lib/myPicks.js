/**
 * PressPlay Today — a signed-in player's own What Happens Next? picks and points (PP-108).
 *
 * The page is cached for five minutes and shared by everyone, so a player's own
 * picks never go in it: the browser asks /api/my-picks (never cached) for them.
 * Reads only that player's rows, for the questions the page names.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
const MAX_IDS = 40;

/** The game ids a request names ("3,7,9"): whole positive numbers, no repeats, at most 40; null when the list is bad. */
export function parseIds(text) {
  if (typeof text !== "string" || text.length > 400) return null;
  const ids = text.split(",").map((x) => (/^\d{1,15}$/.test(x) ? Number(x) : NaN));
  if (ids.length === 0 || ids.length > MAX_IDS || ids.some((n) => !Number.isSafeInteger(n) || n < 1)) return null;
  return [...new Set(ids)];
}

/**
 * { picks: { [gameId]: optionIndex }, points: { [gameId]: net points in the ledger } } for one player, or { error }.
 * A game with no points row has no entry in `points`.
 */
export async function myPicks(supabase, playerId, ids) {
  const answers = await supabase.from("game_answers").select("game_id,choice").eq("player_id", playerId).in("game_id", ids).order("id");
  if (answers.error) return { error: answers.error.message };
  const ledger = await supabase.from("point_events").select("game_id,points").eq("player_id", playerId).eq("rule_key", "correct_prediction").in("game_id", ids).order("id");
  if (ledger.error) return { error: ledger.error.message };
  const picks = {};
  for (const a of answers.data ?? []) if (!(a.game_id in picks)) picks[a.game_id] = a.choice;
  const points = {};
  for (const e of ledger.data ?? []) points[e.game_id] = (points[e.game_id] ?? 0) + e.points;
  return { picks, points };
}
