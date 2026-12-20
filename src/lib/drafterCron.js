/**
 * PressPlay Today — the daily game drafters, by name, for the timer (PP-67).
 *
 * Vercel's timer calls /api/cron/drafters/<name>, one address per drafter, so
 * each run has its own time limit and one failing drafter never stops the
 * others. Each entry runs the same function the command line does and turns
 * its result into { ok, report, errors }: counts, ids and dollars only, never
 * story text. A drafter that did not run at all (`off`, e.g. no Claude key)
 * counts as failed here, so the timer's log shows it instead of a quiet pass.
 * A drafter that already drafted today makes no new game and no call (its own
 * "one a day" check), so running twice in a day is harmless.
 *
 * Plain relative imports only, so `node --test` can load it.
 */
import { draftLocalQuiz, quizReportLine as localQuizLine } from "./localQuiz.js";
import { draftPredictions, report as predictReport, RUN_BUDGET_MS } from "./localPredict.js";
import { draftLocalPoll, pollReportLine } from "./localPoll.js";
import { draftLocalSatire, satireReportLine } from "./localSatire.js";
import { draftLocalHeadline, headlineReportLine } from "./localHeadline.js";
import { draftLocalNeighborhood, neighborhoodReportLine } from "./localNeighborhood.js";
import { draftDailyNewsQuiz, quizReportLine as newsQuizLine } from "./dailyNewsQuiz.js";

export const DRAFTERS = {
  "local-quiz": { run: (db) => draftLocalQuiz(db), line: localQuizLine },
  "local-predict": { run: (db) => draftPredictions(db, { budgetMs: RUN_BUDGET_MS }), line: (r) => predictReport(r).at(-1) },
  "local-poll": { run: (db) => draftLocalPoll(db), line: pollReportLine },
  "local-satire": { run: (db) => draftLocalSatire(db), line: satireReportLine },
  "local-headline": { run: (db) => draftLocalHeadline(db), line: headlineReportLine },
  "local-neighborhood": { run: (db) => draftLocalNeighborhood(db), line: neighborhoodReportLine },
  "daily-news-quiz": { run: (db) => draftDailyNewsQuiz(db), line: newsQuizLine },
};

/** The drafter for a name from the address, or null. Own keys only, so "constructor" is not a drafter. */
export function drafterFor(name) {
  return typeof name === "string" && Object.hasOwn(DRAFTERS, name) ? DRAFTERS[name] : null;
}

/** Run one drafter. Never throws. Returns { ok, report, errors }. */
export async function runDrafter(name, supabase) {
  const d = drafterFor(name);
  if (!d) return { ok: false, report: `unknown drafter ${name}`, errors: [] };
  if (!supabase) return { ok: false, report: `${name}: no database (the Supabase keys are not set)`, errors: [] };
  try {
    const r = await d.run(supabase);
    const errors = r.errors || [];
    const ok = !r.off && !r.failed;
    return { ok, report: ok || !r.off ? d.line(r) : `${name}: not run (${r.off})`, errors };
  } catch (err) {
    return { ok: false, report: `${name}: stopped by an error`, errors: [`${err.name}: ${err.message}`] };
  }
}
