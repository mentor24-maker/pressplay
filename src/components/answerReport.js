"use client";
/**
 * How a game tells the results panel beside it what was just answered (PP-104).
 * A game with no panel around it (the admin preview, the sample newspaper page)
 * gets a function that does nothing, so nothing is saved there.
 */
import { createContext, useContext } from "react";

export const AnswerReport = createContext(() => {});

/**
 * report({ gameId, question, options, labels, choice, answer }): `labels` are the options as shown, when they differ; `answer` is the
 * right option's index when the game already knows it (a prediction's result, a preview), else left out.
 * It returns a promise of { answer, explanation, source, url }, the right answer the server sends back (PP-105), or null when that
 * could not be had. Outside a PlayBoard it does nothing and returns nothing.
 */
export const useAnswerReport = () => useContext(AnswerReport);
