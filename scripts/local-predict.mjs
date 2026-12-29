#!/usr/bin/env node
/**
 * Draft City Hall Challenge predictions from today's Local stories (PP-29).
 *   node scripts/local-predict.mjs        → ask Claude, save each good draft to `games` (type predict, status draft)
 *   node scripts/local-predict.mjs --dry  → ask Claude and print the drafts; save nothing to `games`
 * Needs the Supabase keys and ANTHROPIC_API_KEY. Calls count against the
 * fact sheets' $10 monthly cap. Prints the drafted questions, options, answer
 * dates and counts only, never article text.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { newsroomFromArgs } from "../src/lib/newsrooms.js";
import { draftPredictions, report } from "../src/lib/localPredict.js";

let newsroomId;
try { newsroomId = newsroomFromArgs(process.argv); } catch (e) { console.error(e.message); process.exit(2); }
console.log(`Newsroom ${newsroomId}${process.argv.some((a) => a.startsWith("--newsroom")) ? "" : " (the first newsroom, since --newsroom was left out)"}`);
const dryRun = process.argv.includes("--dry");
const db = supabaseAdmin();
const { client } = await lessonClient(db, newsroomId, "local-predict");
const r = await draftPredictions(db, { client, newsroomId, dryRun });
report(r).forEach((l) => console.log(l));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.off || r.failed ? 1 : 0);
