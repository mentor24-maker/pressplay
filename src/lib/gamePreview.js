/**
 * Preview as a player (PP-72): which public player plays a saved game, and the
 * game shaped by the same functions the public page uses, so the preview and the
 * site cannot drift apart. The preview keeps the answers (PP-105): it saves
 * nothing, so it works them out itself. Pure; the admin game page does the drawing.
 */
import { isKnowYourCity, fullQuiz as knowYourCityQuiz } from "./knowYourCity.js";
import { isDailyNewsQuiz, fullQuiz as dailyNewsQuiz } from "./dailyNewsQuiz.js";
import { fullRound } from "./factFictionSatire.js";
import { publicPrediction } from "./whatHappensNext.js";

// A date before any decision date, so a prediction is always open for a pick.
const LONG_AGO = "0000-01-01";

/**
 * { player, props } for a game a public player knows, or { player: null, reason }
 * with one plain line saying why there is nothing to play.
 *   player: "quiz" (KnowYourCityGame), "round" (FactFictionSatireGame), "predict" (WhatHappensNextGame)
 */
export function previewFor(game) {
  if (!game) return { player: null, reason: "There is no game to preview." };
  if (game.type === "poll") return { player: null, reason: "Polls have no public player, so there is nothing to preview." };
  if (game.type === "quiz") {
    if (isKnowYourCity(game)) {
      const quiz = knowYourCityQuiz(game);
      if (quiz) return { player: "quiz", props: { questions: quiz.questions, name: "Know Your City" } };
      return { player: null, reason: "None of this quiz's questions are complete enough for the public page, so it cannot be previewed." };
    }
    if (isDailyNewsQuiz(game)) {
      const quiz = dailyNewsQuiz(game);
      if (quiz) return { player: "quiz", props: { questions: quiz.questions, name: "Daily News Quiz" } };
      return { player: null, reason: "None of this quiz's questions are complete enough for the public page, so it cannot be previewed." };
    }
    return { player: null, reason: "This quiz's contents are not in a shape any public page plays, so it cannot be previewed." };
  }
  if (game.type === "satire") {
    const round = fullRound(game);
    if (round) return { player: "round", props: { headlines: round.headlines } };
    return { player: null, reason: "The public page needs at least two valid headlines, so this round cannot be previewed." };
  }
  if (game.type === "predict") {
    const prediction = publicPrediction(game, LONG_AGO);
    if (prediction) return { player: "predict", props: { predictions: [prediction], preview: true } };
    return { player: null, reason: "This prediction needs a question and at least two options, so it cannot be previewed." };
  }
  return { player: null, reason: "No public page plays this kind of game, so it cannot be previewed." };
}
