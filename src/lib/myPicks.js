/**
 * PressPlay Today — a signed-in player's own What Happens Next? picks and points (PP-108).
 *
 * The page is cached for five minutes and shared by everyone, so a player's own
 * picks never go in it: the browser asks /api/my-picks (never cached) for them.
 * Reads only that player's rows (or, for a visitor, the rows under their own visitor cookie), for the questions the page names.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { predictionKey, outcomeOf, pointsFor } from "./whatHappensNext.js";

const MAX_IDS = 40;

/** The game ids a request names ("3,7,9"): whole positive numbers, no repeats, at most 40; null when the list is bad. */
export function parseIds(text) {
  if (typeof text !== "string" || text.length > 400) return null;
  const ids = text.split(",").map((x) => (/^\d{1,15}$/.test(x) ? Number(x) : NaN));
  if (ids.length === 0 || ids.length > MAX_IDS || ids.some((n) => !Number.isSafeInteger(n) || n < 1)) return null;
  return [...new Set(ids)];
}

const PAGE = 1000;

/** Every row of a query, a page at a time (the database returns at most 1,000 at once). `build()` returns a fresh query each call. */
async function readAll(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { error: error.message };
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return { rows };
  }
}

/**
 * { picks: { [gameId]: optionIndex }, points: { [gameId]: net points in the ledger }, total } for one player, or { error }.
 * - A pick counts only if it was made on the question as it is written now (an edited question starts fresh).
 * - A game with no points row has no entry in `points`.
 * - `total` is the player's whole `correct_prediction` balance, for every game, not only those named: a question that
 *   has left the page keeps its points in the total.
 */
export async function myPicks(supabase, playerId, ids) {
  const keys = await keysOf(supabase, ids);
  if (keys.error) return { error: keys.error };
  const answers = await supabase.from("game_answers").select("game_id,question,choice").eq("player_id", playerId).in("game_id", ids).order("id");
  if (answers.error) return { error: answers.error.message };
  const ledger = await readAll(() => supabase.from("point_events").select("game_id,points").eq("player_id", playerId).eq("rule_key", "correct_prediction").order("id"));
  if (ledger.error) return { error: ledger.error };
  const { picks, keysOfPicks } = picksOf(answers.data, keys.keys);
  const points = {};
  let total = 0;
  for (const e of ledger.rows) {
    total += e.points;
    if (ids.includes(e.game_id)) points[e.game_id] = (points[e.game_id] ?? 0) + e.points;
  }
  return { picks, keys: keysOfPicks, points, total };
}

/**
 * { picks, keys } a visitor (nobody signed in) saved under this browser's visitor cookie, on the questions as written now, or { error }.
 * `keys` names the question each pick was made on (as written now), so a page cached before the options were reordered can tell the pick is not its own.
 */
export async function visitorPicks(supabase, visitor, ids) {
  const keys = await keysOf(supabase, ids);
  if (keys.error) return { error: keys.error };
  const answers = await supabase.from("game_answers").select("game_id,question,choice").eq("visitor", visitor).in("game_id", ids).order("id");
  if (answers.error) return { error: answers.error.message };
  const { picks, keysOfPicks } = picksOf(answers.data, keys.keys);
  return { picks, keys: keysOfPicks };
}

/**
 * { total } what a visitor's saved picks have earned so far under the rule's `pointsCorrect`, over EVERY question they
 * picked (not only those on the page, so a question that has left the page keeps its points), or { error }.
 * Only picks made on the question as written now count; `total` is null when the rule is off.
 */
export async function visitorPoints(supabase, visitor, pointsCorrect) {
  if (!Number.isInteger(pointsCorrect)) return { total: null };
  const mine = await readAll(() => supabase.from("game_answers").select("game_id,question,choice").eq("visitor", visitor).order("id"));
  if (mine.error) return { error: mine.error };
  const gameIds = [...new Set(mine.rows.map((r) => r.game_id))];
  let total = 0;
  for (let i = 0; i < gameIds.length; i += 100) {
    const games = await supabase.from("games").select("id,type,status,published_at,payload").in("id", gameIds.slice(i, i + 100));
    if (games.error) return { error: games.error.message };
    const rows = mine.rows.filter((r) => gameIds.slice(i, i + 100).includes(r.game_id));
    const { picks } = picksOf(rows, new Map((games.data ?? []).map((g) => [g.id, predictionKey(g)])));
    // The same rule the ledger pays by (pointsEarned.js): a published question pays, and so does a retired one that kept its
    // published date. A question staff moved back to draft pays nobody, so a visitor is not shown points they will not get.
    for (const g of games.data ?? []) if (g.status === "published" || (g.status === "retired" && g.published_at)) total += pointsFor(picks[g.id], outcomeOf(g), pointsCorrect);
  }
  return { total };
}

/** Waits for `promise` for at most `ms`: resolves "done" when it finished (or failed) first, "late" when the time ran out. The promise carries on either way. */
export function settleWithin(promise, ms) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve("late"), ms); });
  return Promise.race([Promise.resolve(promise).then(() => "done", () => "done"), late]).finally(() => clearTimeout(timer));
}

async function keysOf(supabase, ids) {
  const games = await supabase.from("games").select("id,type,payload").in("id", ids);
  if (games.error) return { error: games.error.message };
  return { keys: new Map((games.data ?? []).map((g) => [g.id, predictionKey(g)])) };
}

function picksOf(rows, keys) {
  const picks = {};
  const keysOfPicks = {};
  for (const a of rows ?? []) if (!(a.game_id in picks) && keys.get(a.game_id) === a.question) { picks[a.game_id] = a.choice; keysOfPicks[a.game_id] = a.question; }
  return { picks, keysOfPicks };
}

/**
 * Moves the answers saved under this browser's visitor cookie to the player's account (the same move save_game_answer
 * makes, but without needing a new answer). An answer the account already has for the same question wins: the
 * visitor's copy is dropped. Never makes a new pick: a closed question is not reopened. Returns { gameIds } (the games
 * whose answers moved, to be paid) or { error }.
 */
export async function claimVisitorAnswers(supabase, playerId, visitor) {
  const mine = await readAll(() => supabase.from("game_answers").select("id,game_id,question").eq("visitor", visitor).order("id"));
  if (mine.error) return { error: mine.error };
  if (mine.rows.length === 0) return { gameIds: [] };
  const gameIds = [...new Set(mine.rows.map((r) => r.game_id))];
  const have = new Set();
  for (let i = 0; i < gameIds.length; i += 100) {
    const owned = await readAll(() => supabase.from("game_answers").select("game_id,question").eq("player_id", playerId).in("game_id", gameIds.slice(i, i + 100)).order("id"));
    if (owned.error) return { error: owned.error };
    for (const r of owned.rows) have.add(`${r.game_id}:${r.question}`);
  }
  const drop = mine.rows.filter((r) => have.has(`${r.game_id}:${r.question}`)).map((r) => r.id);
  const move = mine.rows.filter((r) => !have.has(`${r.game_id}:${r.question}`)).map((r) => r.id);
  for (let i = 0; i < drop.length; i += 200) {
    const gone = await supabase.from("game_answers").delete().in("id", drop.slice(i, i + 200)).eq("visitor", visitor);
    if (gone.error) return { error: gone.error.message };
  }
  for (let i = 0; i < move.length; i += 200) {
    const moved = await supabase.from("game_answers").update({ player_id: playerId, visitor: null }).in("id", move.slice(i, i + 200)).eq("visitor", visitor);
    if (moved.error) return { error: moved.error.message };
  }
  return { gameIds };
}
