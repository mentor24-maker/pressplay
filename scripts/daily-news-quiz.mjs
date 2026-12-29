#!/usr/bin/env node
/**
 * Draft today's Daily News Quiz from the command line (PP-43).
 *   node scripts/daily-news-quiz.mjs   → draft one quiz with Claude (needs ANTHROPIC_API_KEY), saved as a draft in `games`
 * Prints one line of counts, ids and dollars, never story text or questions.
 * Exits 1 when a step failed.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { newsroomFromArgs } from "../src/lib/newsrooms.js";
import { draftDailyNewsQuiz, quizReportLine } from "../src/lib/dailyNewsQuiz.js";

let newsroomId;
try { newsroomId = newsroomFromArgs(process.argv); } catch (e) { console.error(e.message); process.exit(2); }
console.log(`Newsroom ${newsroomId}${process.argv.some((a) => a.startsWith("--newsroom")) ? "" : " (the first newsroom, since --newsroom was left out)"}`);
const supabase = supabaseAdmin();
if (!supabase) {
  console.log("No Supabase env vars found: nothing to read. Copy .env.example to .env.local.");
  process.exit(0);
}

const { client } = await lessonClient(supabase, newsroomId, "daily-news-quiz");
const r = await draftDailyNewsQuiz(supabase, { client, newsroomId });
console.log(quizReportLine(r));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.failed ? 1 : 0);
