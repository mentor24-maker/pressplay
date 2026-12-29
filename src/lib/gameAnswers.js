/**
 * PressPlay Today — what players answered, and how everyone else did (PP-104).
 *
 * Anyone can play. Each answer is saved once per person per question: under the
 * player's account when signed in, else under a random id in a cookie only the
 * server can read. Signing in moves that browser's answers to the account.
 * Only a registered player is sent the figures (publicReply).
 *
 * The save, the move and the count are one database function, save_game_answer
 * (supabase/schema.sql). Plain module, no `@/` imports, so `node --test` can load it.
 */
import { fullQuiz as cityQuiz } from "./knowYourCity.js";
import { fullQuiz as newsQuiz } from "./dailyNewsQuiz.js";
import { fullRound, CHOICES } from "./factFictionSatire.js";
import { publicPrediction } from "./whatHappensNext.js";
import { questionKey } from "./questionKey.js";

export const VISITOR_COOKIE = "pp_visitor";
export const VISITOR_COOKIE_DAYS = 365;
/** Anyone can send an answer without an account, so a flood on one game stops here. Registered players are never turned away. */
export const MAX_VISITOR_ANSWERS_PER_DAY = 5000;
const MAX_BODY = 300;
/** A Retry this soon after a first try is the same attempt (the first try saved, but its reply was lost). */
export const RETRY_WINDOW_MS = 2 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isVisitorId = (value) => typeof value === "string" && UUID.test(value);

/**
 * The sign-in check a page can ask for (PP-108). A page that made a pick for the player it believed was signed in sends that
 * player's id in the `X-Expect-Player` header (empty for a visitor). If the sign-in is no longer that one, the answer is
 * refused and nothing is saved, so one person's pick can never be filed as another's, or as a visitor's. No header = no check.
 */
export const EXPECT_HEADER = "x-expect-player";
export const signInChanged = (expected, playerId) => typeof expected === "string" && expected !== (playerId ?? "");

/** A request body as { gameId, question, choice }, or null when anything about it is wrong. */
export function parseAnswer(text) {
  if (typeof text !== "string" || text.length > MAX_BODY) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  const { gameId, question, choice, retry } = body ?? {};
  if (!Number.isSafeInteger(gameId) || gameId < 1) return null;
  if (typeof question !== "string" || !/^[0-9a-z]{1,20}$/.test(question)) return null;
  if (!Number.isInteger(choice) || choice < 0 || choice > 20) return null;
  return { gameId, question, choice, retry: retry === true };
}

/**
 * A published game's questions as { key, options, open, reveal }. They come from
 * the same full shapes the public pages are cut down from (PP-105), so the two
 * cannot disagree. `reveal` is what the player is told after answering,
 * { answer, explanation, source, url }, or null for a prediction, which holds
 * no answer until its result is public. `today` is the Mountain date.
 */
export function questionsOf(game, today) {
  if (game?.status !== "published") return [];
  const entry = (question, options, open = true, reveal = null) => ({ key: questionKey(question, options), options: options.length, open, reveal });
  const round = fullRound(game);
  if (round) return round.headlines.map((h) => entry(h.headline, CHOICES, true, { answer: CHOICES.indexOf(h.answer), explanation: "", source: h.source, url: h.url }));
  const prediction = publicPrediction(game, today);
  if (prediction) return [entry(prediction.question, prediction.options, prediction.open)];
  const quiz = cityQuiz(game) || newsQuiz(game);
  return quiz ? quiz.questions.map((q) => entry(q.question, q.options, true, { answer: q.answer, explanation: q.explanation, source: q.source, url: q.url })) : [];
}

/** The answers' counts as one number per option: [{ choice, n }] -> [4, 0, 2]. */
export function countList(rows, options) {
  const counts = Array(options).fill(0);
  for (const { choice, n } of Array.isArray(rows) ? rows : []) if (choice in counts) counts[choice] = Number(n) || 0;
  return counts;
}

/**
 * Save an answer (unless `save` is false or the question has closed) and count
 * everyone's. Returns { ok, full, mine, counts, reveal, paid, status } (`status`: see answerStatus), { missing: true } for a
 * question that is not being played, or { error }. `paid` is the games a signed-in
 * player's points should be worked out for (src/lib/pointsEarned.js), or null for all.
 */
export async function answerQuestion(supabase, { gameId, question, choice, retry = false }, { playerId = null, visitor = null, save = true, today }) {
  const found = await supabase.from("games").select("id,type,status,payload,published_at").eq("id", gameId).maybeSingle();
  if (found.error) return { error: found.error.message };
  const q = questionsOf(found.data, today).find((x) => x.key === question);
  if (!q || choice >= q.options) return { missing: true };
  // A signed-in player's earlier answers as a visitor join the account in the save below (PP-107):
  // note which games they cover now, so each is paid. null = could not tell, so pay every game.
  let paid = [gameId];
  if (save && q.open && playerId && visitor) {
    paid = [gameId];
    for (let from = 0; paid !== null; from += 1000) { // read in pages: the database returns at most 1,000 rows at a time, silently
      const moving = await supabase.from("game_answers").select("game_id").eq("visitor", visitor).order("id").range(from, from + 999);
      if (moving.error) { paid = null; break; }
      paid = [...new Set([...paid, ...(moving.data ?? []).map((r) => r.game_id)])];
      if ((moving.data ?? []).length < 1000) break;
    }
  }
  // Is this the first answer to this question from this player? Only a first answer can earn points (PP-132): the page
  // is told so here, because its own memory is lost when the page reloads. Only answers already under the player's account count
  // (or, for a visitor, under their cookie): a signed-in player's visitor answers are joining the account in the save below, and are paid for the first time.
  // A Retry (the page's reply was lost) sent soon after may find its own earlier try: that is the same attempt, not an earlier play.
  // Deciding this only words a message, so a failed look is logged and the answer is saved anyway.
  let existed = false;
  let unknown = false;
  if (save && q.open && (playerId || visitor)) {
    let probe = supabase.from("game_answers").select("id,created_at").eq("game_id", gameId).eq("question", question).limit(1);
    probe = playerId ? probe.eq("player_id", playerId) : probe.eq("visitor", visitor);
    const seen = await probe;
    if (seen.error) { console.error(`Could not tell whether an answer was a first one: ${seen.error.message}`); unknown = true; }
    else {
      const row = (seen.data ?? [])[0];
      const when = row ? Date.parse(row.created_at) : NaN;
      existed = !!row && !(retry === true && Number.isFinite(when) && Date.now() - when < RETRY_WINDOW_MS);
    }
  }
  const { data, error } = await supabase.rpc("save_game_answer", {
    p_game: gameId, p_question: question, p_choice: choice, p_player: playerId, p_visitor: visitor,
    p_save: save && q.open, p_max: MAX_VISITOR_ANSWERS_PER_DAY,
  });
  if (error) return { error: error.message };
  if (!data || !Array.isArray(data.counts)) return { error: "the database gave no clear answer" };
  return { ok: true, full: data.full === true, mine: Number.isInteger(data.mine) ? data.mine : null, counts: countList(data.counts, q.options), reveal: q.reveal, paid, status: answerStatus({ saved: save && q.open && data.full !== true, existed, unknown }) };
}

/** What an answer was, for the page's points: "first" (the first answer saved), "before" (an earlier answer counts), "unsaved" (not saved at all), "unknown" (could not tell). */
export function answerStatus({ saved, existed, unknown }) {
  if (!saved) return "unsaved";
  if (unknown) return "unknown";
  return existed ? "before" : "first";
}

/**
 * What the browser is told. Everyone gets the right answer to the question just
 * answered (PP-105); only a registered player gets the figures, and anyone else
 * nothing but "not registered".
 */
export function publicReply(result, registered) {
  const reveal = result.reveal ?? null;
  // `full`: a visitor's answer was not saved because this question reached the day's limit of answers without an account.
  const full = result.full === true && !registered ? { full: true } : {};
  const fresh = { fresh: result.status === "first", status: result.status ?? "unknown" }; // PP-132: only a first answer shows points
  return registered ? { registered: true, mine: result.mine, counts: result.counts, reveal, ...fresh } : { registered: false, reveal, ...fresh, ...full };
}
