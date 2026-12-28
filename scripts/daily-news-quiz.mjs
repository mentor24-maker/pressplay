#!/usr/bin/env node
/**
 * Draft today's Daily News Quiz from the command line (PP-43).
 *   node scripts/daily-news-quiz.mjs   → draft one quiz with Claude (needs ANTHROPIC_API_KEY), saved as a draft in `games`
 * Prints one line of counts, ids and dollars, never story text or questions.
 * Exits 1 when a step failed.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { draftDailyNewsQuiz, quizReportLine } from "../src/lib/dailyNewsQuiz.js";

const supabase = supabaseAdmin();
if (!supabase) {
  console.log("No Supabase env vars found: nothing to read. Copy .env.example to .env.local.");
  process.exit(0);
}

const { client } = await lessonClient(supabase, "daily-news-quiz"); // follows the newsroom's lessons (PP-111)
const r = await draftDailyNewsQuiz(supabase, { client });
console.log(quizReportLine(r));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.failed ? 1 : 0);
