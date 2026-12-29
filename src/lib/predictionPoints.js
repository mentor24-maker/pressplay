/**
 * PressPlay Today — points for What Happens Next? picks (PP-108).
 *
 * A pick pays once staff record the result, and only for a registered player
 * (a visitor's pick is saved under a cookie id and joins an account later).
 * The ledger (`point_events`) is only ever added to, so a corrected result is
 * handled by comparing what each player SHOULD hold for the game with what the
 * ledger already gives, and adding the difference as a new row:
 *
 * - right pick, nothing paid yet  -> + the `correct_prediction` rule's points;
 * - right pick already paid       -> nothing (recording the same result twice changes nobody);
 * - wrong pick, something paid    -> a negative row taking it back;
 * - changed A -> B -> A           -> + , - , + : every step stays visible.
 *
 * Each award's key counts the player's rows for the game so far, not the time:
 * the same step worked out twice (a retry, or two clicks at once) has the same
 * key, so its points are added once, while the next real step has a new key.
 * The rule's points are read when a player is first paid and kept in their row;
 * changing the rule later never reaches back (docs/GAME_LAYER_PLAN.md).
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { loadRules, makeAward, saveAwards } from "./points.js";
import { raiseTopLevels } from "./playerLevel.js";
import { checkBadgesQuietly } from "./badges.js";
import { outcomeOf, predictionKey, todayMountain } from "./whatHappensNext.js";

const PAGE = 1000;
const CHUNK = 500;
const RULE = "correct_prediction";
/** Most players whose badges are checked when a result is recorded; the daily catch-up covers the rest. */
const BADGE_CHECKS_MAX = 200;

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
 * What each player is owed for one recorded result, as { awards, errors, paid, takenBack }.
 *
 * - `game`: the games row (payload.options, payload.outcome).
 * - `picks`: saved picks { player_id, choice } of registered players, one per player.
 * - `ledger`: the `correct_prediction` rows already given for this game, { player_id, points }.
 * - `rules`: from loadRules. A rule switched off pays nobody new, but still takes back a wrong payment.
 */
export function predictionAwards({ game, picks, ledger = [], rules, day = todayMountain(), reason = null, staffId = null }) {
  const outcome = outcomeOf(game);
  const empty = { awards: [], errors: [], paid: 0, takenBack: 0 };
  if (outcome === null || !rules?.[RULE]) return empty;
  const options = game.payload.options.length;
  // Dated the day the result was recorded, so a player paid late still lands in the week the result came in (not today's).
  const recorded = Date.parse(game.payload?.resolved_at);
  const awardDay = Number.isNaN(recorded) ? day : todayMountain(recorded);
  const held = new Map(); // player -> { total, rows }
  for (const row of ledger) {
    const h = held.get(row.player_id) ?? { total: 0, rows: 0 };
    h.total += row.points; h.rows += 1;
    held.set(row.player_id, h);
  }
  const out = { awards: [], errors: [], paid: 0, takenBack: 0 };
  const seen = new Set();
  for (const pick of picks) {
    if (seen.has(pick.player_id)) continue; // one pick per player; the first counts
    seen.add(pick.player_id);
    if (!Number.isInteger(pick.choice) || pick.choice < 0 || pick.choice >= options) continue;
    const h = held.get(pick.player_id) ?? { total: 0, rows: 0 };
    let change = 0;
    if (pick.choice === outcome) {
      if (h.total <= 0 && rules[RULE].enabled === true) change = rules[RULE].points;
    } else if (h.total > 0) {
      change = -h.total;
    }
    if (change === 0) continue;
    const made = makeAward(rules, {
      rule: RULE, playerId: pick.player_id, awardKey: `predict:${game.id}:${pick.player_id}:${h.rows + 1}`,
      day: awardDay, gameId: game.id, question: null, reason: reason ?? (change > 0 ? "Called the result" : "Result corrected: points taken back"),
      staffId, points: change,
    });
    if (made.error) { out.errors.push(made.error); continue; }
    out.awards.push(made.award);
    if (change > 0) out.paid += 1; else out.takenBack += 1;
  }
  return out;
}

async function saveInChunks(supabase, awards) {
  let added = 0;
  for (let i = 0; i < awards.length; i += CHUNK) {
    const saved = await saveAwards(supabase, awards.slice(i, i + CHUNK));
    if (saved.error) return { error: saved.error, added };
    added += saved.added;
  }
  return { added };
}

/**
 * Pays (and takes back) points for one game whose result is recorded, for every registered player who picked.
 * Returns { ok: true, paid, takenBack } (counts of players) or { error } (nothing is rolled back: what was saved before
 * the failure stays, and running it again finishes the rest). Never throws.
 */
export async function payPrediction(supabase, game, { staffId = null, now = Date.now() } = {}) {
  try {
    if (outcomeOf(game) === null) return { ok: true, paid: 0, takenBack: 0 };
    const loaded = await loadRules(supabase);
    if (loaded.error) return { error: loaded.error };
    const picks = await readAll(() => supabase.from("game_answers").select("player_id,choice,question").eq("game_id", game.id).not("player_id", "is", null).order("id"));
    if (picks.error) return { error: picks.error };
    const ledger = await readAll(() => supabase.from("point_events").select("player_id,points").eq("game_id", game.id).eq("rule_key", RULE).order("id"));
    if (ledger.error) return { error: ledger.error };
    // Only a pick made on the question as it is written now counts: an edit gives the question a new key (PP-108 review).
    const key = predictionKey(game);
    const current = picks.rows.filter((p) => p.question === key);
    const { awards, errors, paid, takenBack } = predictionAwards({
      game, picks: current, ledger: ledger.rows, rules: loaded.rules, day: todayMountain(now), staffId,
    });
    // A player's highest level is kept once their total reaches it (PP-128). Every player who picked is checked, on every
    // run and even when a payment fails part way: points saved before a failure, or by an earlier run that then failed,
    // must still raise the level, because a re-run skips players already paid and a later correction could lower the total.
    // A failure here never undoes the points: the dashboard shows the higher of the saved level and the earned one.
    const raiseLevels = async () => {
      const raised = await raiseTopLevels(supabase, current.map((p) => p.player_id));
      if (raised.error) console.error(`A player's highest level was not saved: ${raised.error}`);
    };
    if (errors.length) { await raiseLevels(); return { error: errors.join("; ") }; }
    const saved = await saveInChunks(supabase, awards);
    await raiseLevels();
    if (saved.error) return { error: saved.error };
    // Players just paid may have reached a badge (PP-133). A failed check is logged and never changes the payment; the daily
    // catch-up gives what was missed. A very long list is left to the catch-up too, so recording a result stays quick.
    const paidPlayers = [...new Set(awards.filter((a) => a.points > 0).map((a) => a.player_id))].slice(0, BADGE_CHECKS_MAX);
    for (const id of paidPlayers) await checkBadgesQuietly(supabase, id);
    return { ok: true, paid, takenBack };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}

/**
 * What one player is owed for the recorded results of `games` (full rows), as awards: the same rules as payPrediction,
 * for a player whose picks just joined their account (called by awardPlayer in pointsEarned.js).
 * `picks` are the player's saved answers { game_id, question, choice }, of which only those made on the question as it is
 * written now count; `ledger` their `correct_prediction` rows { game_id, points }.
 */
export function playerPredictionAwards({ playerId, games, picks, ledger = [], rules, day }) {
  const awards = [];
  const errors = [];
  for (const game of games) {
    const key = predictionKey(game);
    const mine = picks.filter((p) => p.game_id === game.id && p.question === key).map((p) => ({ player_id: playerId, choice: p.choice }));
    if (mine.length === 0) continue;
    const rows = ledger.filter((r) => r.game_id === game.id).map((r) => ({ player_id: playerId, points: r.points }));
    const r = predictionAwards({ game, picks: mine, ledger: rows, rules, day });
    awards.push(...r.awards);
    errors.push(...r.errors);
  }
  return { awards, errors };
}
