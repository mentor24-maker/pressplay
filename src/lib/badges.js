/**
 * PressPlay Today — badges (PP-133).
 *
 * A badge is a measure and a target (`game_badges`, supabase/schema.sql): "rounds_finished" 1, "correct_answers" 50 for one
 * game, and so on. A player earns it the moment the measure reaches the target, and keeps it for good (`player_badges` is
 * only ever added to: nothing here deletes a row, so correcting a prediction's result, retiring a game or retiring the
 * badge never takes one away).
 *
 * How each measure is counted (all from the points ledger `point_events`, so the numbers match the dashboard):
 * - `rounds_finished`, `perfect_rounds`: finish_round / perfect_round awards, one per round.
 * - `correct_answers`: correct_answer awards, one per question.
 * - `correct_predictions`: correct_prediction awards, one per game.
 * - `streak_days`: the longest run of days in a row, the very runs the streak bonus uses (pointsEarned.js).
 * An award taken back (a negative row, a corrected prediction) does not count: the rows of one award add up, and it counts only
 * while the sum is above zero, so +20 then -20 is no correct prediction, and +20 -20 +20 is one.
 *
 * Three decisions, also said in the pull request:
 * - A badge for one game counts only awards whose game is still there. A deleted game's awards lose their `game_id`, so
 *   nobody can tell which game they came from: they count toward the all-games badges and not toward a one-game badge.
 *   Both game badges treat them the same way. A badge already earned is kept.
 * - A round finished while its rule was switched off has no ledger row, so it is not counted (the ledger is the one record).
 * - A failed badge check never touches an answer or its points: it is logged, and the daily catch-up gives the badge.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { isKnowYourCity } from "./knowYourCity.js";
import { isDailyNewsQuiz } from "./dailyNewsQuiz.js";

export const MEASURES = Object.freeze(["rounds_finished", "perfect_rounds", "streak_days", "correct_predictions", "correct_answers"]);
const RULE_OF = { rounds_finished: "finish_round", perfect_rounds: "perfect_round", correct_predictions: "correct_prediction", correct_answers: "correct_answer" };
const LEDGER_RULES = Object.values(RULE_OF);
const PAGE = 1000;
const CHUNK = 100;
/** Most badges named on a round's end screen. */
export const ANNOUNCED_MAX = 5;

/** A game's page address as badges name it ("know-your-city"), or null. */
export function gameAddress(game) {
  if (!game) return null;
  if (game.type === "predict") return "what-happens-next";
  if (game.type === "satire") return "fact-fiction-satire";
  if (game.type === "quiz") return isKnowYourCity(game) ? "know-your-city" : isDailyNewsQuiz(game) ? "daily-news-quiz" : null;
  return null;
}

/** A picture name that is safe to put in a path ("first-round"), or "". */
export function pictureName(value) {
  return typeof value === "string" && /^[a-z0-9-]{1,60}$/.test(value) ? value : "";
}

/** The ledger rows of one award share a key: a prediction's rows differ only by their count at the end of the award key. */
function groupOf(row) {
  const rule = row.rule_key;
  if (row.game_id !== null && row.game_id !== undefined) return `${rule}|${row.game_id}|${row.question ?? ""}`;
  return `${rule}|${String(row.award_key ?? "").replace(/^(predict:\d+:[0-9a-f-]+):\d+$/, "$1")}`;
}

/**
 * How many awards of a rule count: { total, byGame } where `byGame` is a Map of game id -> count. An award counts while the
 * rows that share its key add up to more than zero.
 */
export function countAwards(events, rule) {
  const groups = new Map();
  for (const row of events ?? []) {
    if (row.rule_key !== rule || !Number.isFinite(row.points)) continue;
    const key = groupOf(row);
    const g = groups.get(key) ?? { sum: 0, gameId: row.game_id ?? null };
    g.sum += row.points;
    groups.set(key, g);
  }
  const byGame = new Map();
  let total = 0;
  for (const g of groups.values()) {
    if (g.sum <= 0) continue;
    total += 1;
    if (g.gameId !== null) byGame.set(g.gameId, (byGame.get(g.gameId) ?? 0) + 1);
  }
  return { total, byGame };
}

/**
 * What a badge's measure stands at, or null when it cannot be told (a measure the code does not know, or the streak when it
 * was not worked out). `addressOf(gameId)` names a game's page address. `streakLongest` is the longest run of days, or undefined.
 */
export function measureValue(badge, { events, streakLongest, addressOf = () => null, cache = new Map() }) {
  if (!MEASURES.includes(badge.measure)) return null;
  if (badge.measure === "streak_days") return Number.isFinite(streakLongest) && !badge.game ? streakLongest : null;
  const rule = RULE_OF[badge.measure];
  if (!cache.has(rule)) cache.set(rule, countAwards(events, rule));
  const counted = cache.get(rule);
  if (!badge.game) return counted.total;
  let n = 0;
  for (const [gameId, count] of counted.byGame) if (addressOf(gameId) === badge.game) n += count;
  return n;
}

/** The badges whose target is reached and that the player does not hold: [{ badge, value }]. Only active badges are given. */
export function badgesDue({ badges, held, events, streakLongest, addressOf, log = (m) => console.error(m) }) {
  const have = new Set(held);
  const cache = new Map();
  const due = [];
  for (const badge of badges ?? []) {
    if (badge.status !== "active" || have.has(badge.key)) continue;
    if (!MEASURES.includes(badge.measure)) { log(`Badge ${badge.key} names a measure this code does not know (${badge.measure}); it was skipped.`); continue; }
    const value = measureValue(badge, { events, streakLongest, addressOf, cache });
    if (value !== null && value >= badge.target) due.push({ badge, value });
  }
  return due;
}

async function readAll(build) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) return { error: error.message || "a read failed" };
    if (!Array.isArray(data)) return { error: "a read failed" };
    rows.push(...data);
    if (data.length < PAGE) return { rows };
  }
}

/** The player's ledger rows that badges count, a page at a time: { rows } or { error }. */
export function readBadgeEvents(supabase, playerId) {
  return readAll(() => supabase.from("point_events").select("rule_key,points,game_id,question,award_key").eq("player_id", playerId).in("rule_key", LEDGER_RULES).order("id"));
}

/** A function from a game id to its page address, read from the database for the ids given: { addressOf } or { error }. */
export async function addressReader(supabase, gameIds) {
  const map = new Map();
  const ids = [...new Set(gameIds)];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await supabase.from("games").select("id,type,payload").in("id", ids.slice(i, i + CHUNK));
    if (error) return { error: error.message || "a read failed" };
    for (const g of data ?? []) map.set(g.id, gameAddress(g));
  }
  return { addressOf: (id) => map.get(id) ?? null };
}

const longestRun = (runs) => (Array.isArray(runs) ? runs.reduce((max, run) => Math.max(max, run.length), 0) : undefined);

/**
 * Gives a player the badges they have earned. Never throws: { ok: true, given: [badge keys] } or { error }.
 * - `streakRuns`: the days in a row (earnedAwards' `runs`); left out, the streak badges wait for a check that has it.
 * - `pending`: awards worked out but not saved yet (report-only mode), counted as if they were in the ledger.
 * - `dryRun`: writes nothing; `given` is what a real check would give at this moment.
 * Safe to run again and at the same moment as itself: the database keeps one row per player and badge, so a badge is given once.
 */
export async function checkBadges(supabase, playerId, { streakRuns, pending = [], dryRun = false } = {}) {
  try {
    const badgeRows = await supabase.from("game_badges").select("key,name,description,picture,measure,target,game,status");
    if (badgeRows.error) return { error: badgeRows.error.message || "the badges could not be read" };
    const active = (badgeRows.data ?? []).filter((b) => b.status === "active");
    if (active.length === 0) return { ok: true, given: [] };
    const heldRows = await readAll(() => supabase.from("player_badges").select("badge_key").eq("player_id", playerId).order("badge_key"));
    if (heldRows.error) return { error: heldRows.error };
    const events = await readBadgeEvents(supabase, playerId);
    if (events.error) return { error: events.error };
    const all = [...events.rows, ...pending.filter((p) => LEDGER_RULES.includes(p.rule_key))];
    let addressOf = () => null;
    if (active.some((b) => b.game)) {
      const read = await addressReader(supabase, all.map((r) => r.game_id).filter((id) => id !== null && id !== undefined));
      if (read.error) return { error: read.error };
      addressOf = read.addressOf;
    }
    const due = badgesDue({ badges: active, held: heldRows.rows.map((r) => r.badge_key), events: all, streakLongest: longestRun(streakRuns), addressOf });
    if (due.length === 0 || dryRun) return { ok: true, given: due.map((d) => d.badge.key) };
    // `ignoreDuplicates` is "on conflict do nothing": a badge given a moment ago by another check is skipped, and only
    // the rows really added come back, so two checks at once give it once and each reports only its own.
    const { data, error } = await supabase.from("player_badges")
      .upsert(due.map((d) => ({ player_id: playerId, badge_key: d.badge.key })), { onConflict: "player_id,badge_key", ignoreDuplicates: true })
      .select("badge_key");
    if (error) return { error: error.message || "the badges could not be saved" };
    return { ok: true, given: (data ?? []).map((r) => r.badge_key) };
  } catch (e) {
    return { error: e?.message || String(e) };
  }
}

/** Checks a player's badges and only logs a failure: the caller's answer and points never depend on it. Returns the check's result. */
export async function checkBadgesQuietly(supabase, playerId, options) {
  const r = await checkBadges(supabase, playerId, options);
  if (r.error) console.error(`A player's badges could not be checked (the daily catch-up will give them): ${r.error}`);
  return r;
}

/**
 * What the dashboard shows: { earned: [{ key, name, description, picture, earnedAt }] newest first,
 * toGo: [{ key, name, description, picture, value, target }] } where `value` never passes the target.
 * A retired badge is shown only to those who hold it. A measure the code does not know is logged and left out; the streak when it was not worked out shows no progress (`value: null`).
 */
export function badgeProgress({ badges, held, events, streakLongest, addressOf, log }) {
  const heldAt = new Map((held ?? []).map((h) => [h.badge_key, h.earned_at]));
  const cache = new Map();
  const base = (b) => ({ key: b.key, name: b.name, description: b.description ?? "", picture: pictureName(b.picture) });
  const earned = [];
  const toGo = [];
  for (const b of badges ?? []) {
    if (heldAt.has(b.key)) { earned.push({ ...base(b), earnedAt: heldAt.get(b.key) }); continue; }
    if (b.status !== "active") continue;
    if (!MEASURES.includes(b.measure)) { (log ?? ((m) => console.error(m)))(`Badge ${b.key} names a measure this code does not know (${b.measure}); it was skipped.`); continue; }
    const value = measureValue(b, { events, streakLongest, addressOf, cache });
    toGo.push({ ...base(b), value: value === null ? null : Math.min(value, b.target), target: b.target });
  }
  earned.sort((a, b) => String(b.earnedAt).localeCompare(String(a.earnedAt)));
  toGo.sort((a, b) => ((b.value ?? 0) / b.target) - ((a.value ?? 0) / a.target));
  return { earned, toGo };
}

/**
 * The badges to announce at the end of a round: the player's badges earned since their first answer to the round, newest
 * first, at most `ANNOUNCED_MAX`: [{ key, name, description, picture }], or { error }.
 */
export async function recentBadges(supabase, playerId, sinceIso) {
  const held = await supabase.from("player_badges").select("badge_key,earned_at").eq("player_id", playerId).gte("earned_at", sinceIso).order("earned_at", { ascending: false }).limit(ANNOUNCED_MAX);
  if (held.error) return { error: held.error.message || "a read failed" };
  const keys = (held.data ?? []).map((r) => r.badge_key);
  if (keys.length === 0) return { badges: [] };
  const named = await supabase.from("game_badges").select("key,name,description,picture").in("key", keys);
  if (named.error) return { error: named.error.message || "a read failed" };
  const byKey = new Map((named.data ?? []).map((b) => [b.key, b]));
  return { badges: keys.filter((k) => byKey.has(k)).map((k) => { const b = byKey.get(k); return { key: b.key, name: b.name, description: b.description ?? "", picture: pictureName(b.picture) }; }) };
}
