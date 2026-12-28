"use client";
/**
 * How a game tells the results panel beside it what was just answered (PP-104).
 * A game with no panel around it (the admin preview, the sample newspaper page)
 * gets a function that does nothing, so nothing is saved there.
 */
import { createContext, useContext } from "react";

export const AnswerReport = createContext(() => {});

/** report({ gameId, question, options, labels, choice, answer }): `labels` are the options as shown, when they differ; `answer` is the right option's index, or null when there is none yet. */
export const useAnswerReport = () => useContext(AnswerReport);
