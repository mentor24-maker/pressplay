import { test } from "node:test";
import assert from "node:assert/strict";
import { costOf } from "./factSheets.js";
import { quizWorstCaseCost as newsQuizBooking, QUIZ_MAX_OUTPUT_TOKENS as NEWS_MAX } from "./dailyNewsQuiz.js";
import { quizWorstCaseCost as localQuizBooking, buildQuizPrompt, QUIZ_MAX_OUTPUT_TOKENS as QUIZ_MAX } from "./localQuiz.js";
import { pollWorstCaseCost, buildPollPrompt, POLL_MAX_OUTPUT_TOKENS } from "./localPoll.js";
import { headlineWorstCaseCost, buildHeadlinePrompt, HEADLINE_MAX_OUTPUT_TOKENS } from "./localHeadline.js";
import { neighborhoodWorstCaseCost, buildNeighborhoodPrompt, NEIGHBORHOOD_MAX_OUTPUT_TOKENS } from "./localNeighborhood.js";
import { worstCaseCost as predictBooking, buildPrompt as buildPredictPrompt, MAX_OUTPUT_TOKENS as PREDICT_MAX } from "./localPredict.js";
import { satireWorstCaseCost, buildSatirePrompt, SATIRE_MAX_OUTPUT_TOKENS } from "./localSatire.js";

const story = (n) => ({
  id: n, guid: `g${n}`, title: `Denver council story ${n}`, snippet: "x".repeat(300), source: "The Denver Post", category: "loc",
  url: `https://news.example/${n}`, published_at: "2026-12-20T12:00:00.000Z", attention: 50,
});
const stories = [1, 2, 3, 4, 5].map(story);

// A call that writes all its input to the cache and uses every output token is the dearest a call gets.
const dearest = (promptChars, maxOut) =>
  costOf({ prompt_tokens: promptChars, prompt_tokens_details: { cache_write_tokens: promptChars }, completion_tokens: maxOut });

const cases = [
  ["daily news quiz", newsQuizBooking(stories), buildQuizPrompt(stories).length, NEWS_MAX],
  ["local quiz", localQuizBooking(stories), buildQuizPrompt(stories).length, QUIZ_MAX],
  ["local poll", pollWorstCaseCost(stories[0]), buildPollPrompt(stories[0]).length, POLL_MAX_OUTPUT_TOKENS],
  ["local headline", headlineWorstCaseCost(stories), buildHeadlinePrompt(stories).length, HEADLINE_MAX_OUTPUT_TOKENS],
  ["local neighborhood", neighborhoodWorstCaseCost(stories), buildNeighborhoodPrompt(stories).length, NEIGHBORHOOD_MAX_OUTPUT_TOKENS],
  ["local predict", predictBooking(stories[0]), buildPredictPrompt(stories[0]).length, PREDICT_MAX],
  ["local satire", satireWorstCaseCost(stories), buildSatirePrompt(stories).length, SATIRE_MAX_OUTPUT_TOKENS],
];

for (const [name, booking, promptChars, maxOut] of cases) {
  test(`${name}: the booking covers a call that writes all its input to the cache`, () => {
    assert.ok(booking >= dearest(promptChars, maxOut), `${booking} < ${dearest(promptChars, maxOut)}`);
  });
}
