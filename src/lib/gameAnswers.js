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
import { publicQuiz as cityQuiz } from "./knowYourCity.js";
import { publicQuiz as newsQuiz } from "./dailyNewsQuiz.js";
import { publicRound, CHOICES } from "./factFictionSatire.js";
import { publicPrediction } from "./whatHappensNext.js";
import { questionKey } from "./questionKey.js";

export const VISITOR_COOKIE = "pp_visitor";
export const VISITOR_COOKIE_DAYS = 365;
/** Anyone can send an answer without an account, so a flood on one game stops here. Registered players are never turned away. */
export const MAX_VISITOR_ANSWERS_PER_DAY = 5000;
const MAX_BODY = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isVisitorId = (value) => typeof value === "string" && UUID.test(value);

/** A request body as { gameId, question, choice }, or null when anything about it is wrong. */
export function parseAnswer(text) {
  if (typeof text !== "string" || text.length > MAX_BODY) return null;
  let body;
  try { body = JSON.parse(text); } catch { return null; }
  const { gameId, question, choice } = body ?? {};
  if (!Number.isSafeInteger(gameId) || gameId < 1) return null;
  if (typeof question !== "string" || !/^[0-9a-z]{1,20}$/.test(question)) return null;
  if (!Number.isInteger(choice) || choice < 0 || choice > 20) return null;
  return { gameId, question, choice };
}

/** A published game's questions as { key, options, open }: shaped by the public page's own functions, so the two cannot disagree. `today` is the Mountain date. */
export function questionsOf(game, today) {
  if (game?.status !== "published") return [];
  const entry = (question, options, open = true) => ({ key: questionKey(question, options), options: options.length, open });
  const round = publicRound(game);
  if (round) return round.headlines.map((h) => entry(h.headline, CHOICES));
  const prediction = publicPrediction(game, today);
  if (prediction) return [entry(prediction.question, prediction.options, prediction.open)];
  const quiz = cityQuiz(game) || newsQuiz(game);
  return quiz ? quiz.questions.map((q) => entry(q.question, q.options)) : [];
}

/** The answers' counts as one number per option: [{ choice, n }] -> [4, 0, 2]. */
export function countList(rows, options) {
  const counts = Array(options).fill(0);
  for (const { choice, n } of Array.isArray(rows) ? rows : []) if (choice in counts) counts[choice] = Number(n) || 0;
  return counts;
}

/**
 * Save an answer (unless `save` is false or the question has closed) and count
 * everyone's. Returns { ok, full, mine, counts }, { missing: true } for a
 * question that is not being played, or { error }.
 */
export async function answerQuestion(supabase, { gameId, question, choice }, { playerId = null, visitor = null, save = true, today }) {
  const found = await supabase.from("games").select("id,type,status,payload,published_at").eq("id", gameId).maybeSingle();
  if (found.error) return { error: found.error.message };
  const q = questionsOf(found.data, today).find((x) => x.key === question);
  if (!q || choice >= q.options) return { missing: true };
  const { data, error } = await supabase.rpc("save_game_answer", {
    p_game: gameId, p_question: question, p_choice: choice, p_player: playerId, p_visitor: visitor,
    p_save: save && q.open, p_max: MAX_VISITOR_ANSWERS_PER_DAY,
  });
  if (error) return { error: error.message };
  if (!data || !Array.isArray(data.counts)) return { error: "the database gave no clear answer" };
  return { ok: true, full: data.full === true, mine: Number.isInteger(data.mine) ? data.mine : null, counts: countList(data.counts, q.options) };
}

/** What the browser is told: the figures for a registered player, and nothing but "not registered" for anyone else. */
export function publicReply(result, registered) {
  return registered ? { registered: true, mine: result.mine, counts: result.counts } : { registered: false };
}
