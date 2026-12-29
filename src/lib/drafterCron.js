/**
 * PressPlay Today — the daily game drafters, by name, for the timer (PP-67).
 *
 * Vercel's timer calls /api/cron/drafters/<name>, one address per drafter, so
 * each run has its own time limit and one failing drafter never stops the
 * others. Each entry runs the same function the command line does and turns
 * its result into { ok, report, errors }: counts, ids and dollars only, never
 * story text. A drafter that did not run at all (`off`, e.g. no Anthropic key)
 * counts as failed here, so the timer's log shows it instead of a quiet pass.
 * A drafter that already drafted today makes no new game and no call (its own
 * "one a day" check), so running twice in a day is harmless.
 *
 * Plain relative imports only, so `node --test` can load it.
 */
import { draftLocalQuiz, quizReportLine as localQuizLine } from "./localQuiz.js";
import { draftPredictions, report as predictReport, RUN_BUDGET_MS, dayStartIn } from "./localPredict.js";
import { draftLocalPoll, pollReportLine } from "./localPoll.js";
import { draftLocalSatire, satireReportLine } from "./localSatire.js";
import { draftLocalHeadline, headlineReportLine } from "./localHeadline.js";
import { draftLocalNeighborhood, neighborhoodReportLine } from "./localNeighborhood.js";
import { lessonClient, recordLessonsUsed } from "./gameLessons.js";
import { needNewsroom } from "./newsrooms.js";
import { draftDailyNewsQuiz, quizReportLine as newsQuizLine } from "./dailyNewsQuiz.js";

/** The timer runs at 5 AM Mountain, when today holds few stories: look back to the start of the previous Mountain day. */
export const predictSince = (now = Date.now()) => dayStartIn(now - 24 * 36e5);

export const DRAFTERS = {
  "local-quiz": { run: (db, client, newsroomId) => draftLocalQuiz(db, { client, newsroomId }), line: localQuizLine },
  "local-predict": { run: (db, client, newsroomId) => draftPredictions(db, { client, newsroomId, budgetMs: RUN_BUDGET_MS, sinceMs: predictSince() }), line: (r) => predictReport(r).at(-1) },
  "local-poll": { run: (db, client, newsroomId) => draftLocalPoll(db, { client, newsroomId }), line: pollReportLine },
  "local-satire": { run: (db, client, newsroomId) => draftLocalSatire(db, { client, newsroomId }), line: satireReportLine },
  "local-headline": { run: (db, client, newsroomId) => draftLocalHeadline(db, { client, newsroomId }), line: headlineReportLine },
  "local-neighborhood": { run: (db, client, newsroomId) => draftLocalNeighborhood(db, { client, newsroomId }), line: neighborhoodReportLine },
  "daily-news-quiz": { run: (db, client, newsroomId) => draftDailyNewsQuiz(db, { client, newsroomId }), line: newsQuizLine },
};

/** The four playable games' drafters, in the order staff see their buttons (PP-70). The other three are not runnable by hand. */
export const STAFF_DRAFTERS = [
  { name: "daily-news-quiz", label: "Daily News Quiz" },
  { name: "local-predict", label: "What Happens Next?" },
  { name: "local-quiz", label: "Know Your City" },
  { name: "local-satire", label: "Fact, Fiction, or Satire" },
];

/** The drafter for a name from the address, or null. Own keys only, so "constructor" is not a drafter. */
export function drafterFor(name) {
  return typeof name === "string" && Object.hasOwn(DRAFTERS, name) ? DRAFTERS[name] : null;
}

/** The ids of the games a run saved: one for most drafters, several for What Happens Next?. */
export const draftedIds = (r) => [r?.drafted?.id, ...(r?.drafts || []).map((d) => d.gameId)].filter(Number.isInteger);

/**
 * Run one drafter for ONE newsroom (PP-111, PP-126, PP-137): its lessons, its own "already drafted today" check, its games and its $10 budget.
 * Never throws. Returns { ok, capped, report, errors }.
 * `newsroomId` is required: a run that does not name one fails, never drafts for newsroom 1 by default.
 */
export async function runDrafter(name, supabase, { newsroomId, lessonsFor = lessonClient } = {}) {
  const d = drafterFor(name);
  if (!d) return { ok: false, report: `unknown drafter ${name}`, errors: [] };
  if (!supabase) return { ok: false, report: `${name}: no database (the Supabase keys are not set)`, errors: [] };
  try {
    needNewsroom(newsroomId);
  } catch (e) {
    return { ok: false, report: `${name}: not run (${e.message})`, errors: [e.message] };
  }
  try {
    const { client, lessons } = await lessonsFor(supabase, newsroomId, name);
    const r = await d.run(supabase, client, newsroomId);
    const unrecorded = await recordLessonsUsed(supabase, newsroomId, draftedIds(r), lessons);
    const errors = [...(r.errors || []), ...(unrecorded ? [unrecorded] : [])];
    // A run stopped by the monthly cap made no drafts, so it shows as failed in the timer's log too.
    const ok = !r.off && !r.failed && !r.capped;
    return { ok, capped: !!r.capped, report: !r.off ? d.line(r) : `${name}: not run (${r.off})`, errors };
  } catch (err) {
    return { ok: false, report: `${name}: stopped by an error`, errors: [`${err.name}: ${err.message}`] };
  }
}
