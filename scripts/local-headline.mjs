#!/usr/bin/env node
/**
 * Draft today's "Complete the Local Headline" game from the command line (PP-32).
 *   node scripts/local-headline.mjs        → ask Claude, save one draft game to `games` (type quiz, format headline)
 *   node scripts/local-headline.mjs --dry  → ask Claude and print the drafted items; save nothing to `games`
 * Needs the Supabase keys and ANTHROPIC_API_KEY. The call counts against the
 * fact sheets' $10 monthly cap. Prints a summary line of counts, ids and
 * dollars, then the drafted items. Exits 1 when a step failed.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { FIRST_NEWSROOM } from "../src/lib/newsrooms.js";
import { draftLocalHeadline, headlineReportLine, headlineItemLines } from "../src/lib/localHeadline.js";

const dryRun = process.argv.includes("--dry");
const db = supabaseAdmin();
const { client } = await lessonClient(db, FIRST_NEWSROOM, "local-headline"); // follows the first newsroom's lessons: every drafted game is its own until PP-127
const r = await draftLocalHeadline(db, { client, dryRun });
console.log(headlineReportLine(r));
headlineItemLines(r).forEach((l) => console.log(l));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.off || r.failed ? 1 : 0);
