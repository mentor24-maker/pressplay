/**
 * PressPlay Today — the What Happens Next? page's data (PP-42).
 *
 * The drafter (src/lib/localPredict.js) saves a question as a DRAFT in `games`
 * (type 'predict'). Publishing is the admin Games manager's path
 * (src/lib/adminGames.js), which also records the real outcome later; the
 * outcome lives in the game's payload (`outcome` = index into `options`,
 * `outcome_note`, `resolved_at`), so no accounts or new tables are needed.
 * A reader's pick is remembered in their own browser (see WhatHappensNextGame).
 *
 * POINTS ONLY, NO PRIZES (docs/TOP_3_GAMES.md, the contest-law warning):
 * a correct pick earns the `correct_prediction` rule's points and nothing else
 * is given out. For a registered player the points are in the ledger
 * (src/lib/predictionPoints.js, PP-108); the browser's own tally below is only
 * for a visitor.
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { STORY_TIME_ZONE } from "./storyTime.js";
import { questionKey } from "./questionKey.js";

export const PAGE_PATH = "/what-happens-next";
const RECENT = 40;

/** Today's date "YYYY-MM-DD" in Mountain time. */
export function todayMountain(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STORY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now));
}

/** True for a games row that is a drafted What Happens Next? question. */
export function isPrediction(game) {
  const p = game?.payload;
  return !!game && game.type === "predict" && !!p && typeof p.question === "string" && p.question.trim() !== ""
    && Array.isArray(p.options) && p.options.length >= 2 && p.options.every((o) => typeof o === "string" && o.trim());
}

/**
 * The key a saved pick carries for the question AS IT IS WRITTEN NOW (the same one the answer route files it under).
 * Editing the question or its options changes it, so a pick made on an older wording no longer matches. Null if not a prediction.
 */
export function predictionKey(game) {
  if (!isPrediction(game)) return null;
  return questionKey(game.payload.question.trim(), game.payload.options.map((o) => o.trim()));
}

/** The recorded outcome index, or null while the result is not known. */
export function outcomeOf(game) {
  const o = game?.payload?.outcome;
  const n = game?.payload?.options?.length || 0;
  return Number.isInteger(o) && o >= 0 && o < n ? o : null;
}

/** Is a question's decision day here (today or earlier) with no result recorded yet? `today` is "YYYY-MM-DD" (Mountain). No date means never due. */
export function isResultDue(game, today) {
  if (!isPrediction(game) || outcomeOf(game) !== null) return false;
  const d = game.payload.answer_date;
  return typeof d === "string" && d !== "" && d <= today;
}

/** Only what the page needs from a question. Null if it is not a valid prediction. `today` is "YYYY-MM-DD" (Mountain). */
export function publicPrediction(game, today) {
  if (!isPrediction(game)) return null;
  const p = game.payload;
  const outcome = outcomeOf(game);
  const answerDate = typeof p.answer_date === "string" ? p.answer_date : "";
  return {
    id: game.id,
    question: p.question.trim(),
    options: p.options.map((o) => o.trim()),
    answerDate,
    // picks close on the day the decision is due, so nobody picks after it is known
    open: outcome === null && !(answerDate && answerDate <= today),
    outcome,
    note: outcome !== null && typeof p.outcome_note === "string" ? p.outcome_note.trim() : "",
    source: typeof p.source === "string" ? p.source : "",
    url: typeof p.url === "string" && /^https?:\/\//i.test(p.url) ? p.url : "",
    publishedAt: game.published_at || null,
  };
}

/** The published questions as the page shows them, newest first. */
export async function listPredictions(supabase, today = todayMountain()) {
  const { data, error } = await supabase.from("games")
    .select("id,type,status,payload,created_at,published_at")
    .eq("type", "predict")
    .eq("status", "published")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(RECENT);
  if (error) throw new Error(error.message);
  return (data || []).map((g) => publicPrediction(g, today)).filter(Boolean);
}

/** Points for one pick: `points` (the rule's value) when it matches a recorded outcome, else 0. */
export function pointsFor(pick, outcome, points) {
  return Number.isInteger(pick) && Number.isInteger(points) && outcome !== null && pick === outcome ? points : 0;
}

/** A reader's total over `predictions`, given `picks` = { [gameId]: optionIndex }. */
export function totalPoints(predictions, picks, points) {
  let total = 0;
  for (const p of predictions) total += pointsFor(picks?.[p.id], p.outcome, points);
  return total;
}

/**
 * Fold results the reader has now seen into their saved `earned` map
 * ({ [gameId]: points }). An entry is never lowered or removed, so a question
 * that later drops off the list (newer ones push it out, or staff unpublish it)
 * cannot take points away. Returns a new map.
 */
export function mergeEarned(earned, predictions, picks, points) {
  const next = { ...(earned && typeof earned === "object" && !Array.isArray(earned) ? earned : {}) };
  for (const p of predictions) {
    if (p.outcome === null || !Number.isInteger(picks?.[p.id])) continue;
    const pts = pointsFor(picks[p.id], p.outcome, points);
    if (!(next[p.id] >= pts)) next[p.id] = pts;
  }
  return next;
}

/** Sum of a saved `earned` map. */
export function earnedTotal(earned) {
  let total = 0;
  for (const v of Object.values(earned || {})) if (Number.isFinite(v) && v > 0) total += v;
  return total;
}

/** Is a question still open to picks right now? `today` is "YYYY-MM-DD" (Mountain), checked in the browser so a stale page cannot lock late. */
export function isOpenNow(prediction, today) {
  return prediction.outcome === null && !(prediction.answerDate && prediction.answerDate <= today);
}

/** A saved pick that is a real option index, else null. */
export function validPick(value, optionCount) {
  return Number.isInteger(value) && value >= 0 && value < optionCount ? value : null;
}

/**
 * The pick the server holds for a question, as the PAGE may show it (PP-108): null when the server holds none, or holds one
 * made on the question as written now while this page still has the older order of options (a page cached before staff
 * reordered them would otherwise show the opposite option as locked). `held` is { picks, keys } from /api/my-picks.
 */
export function heldPick(held, prediction) {
  const pick = validPick(held?.picks?.[prediction.id], prediction.options.length);
  if (pick === null) return null;
  return held?.keys?.[prediction.id] === questionKey(prediction.question, prediction.options) ? pick : null;
}
