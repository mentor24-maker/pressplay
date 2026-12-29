#!/usr/bin/env node
/**
 * Draft today's "Guess the Neighborhood" local quiz from the command line (PP-33).
 *   node scripts/local-neighborhood.mjs        → ask Claude, save one draft quiz to `games` (type quiz, format neighborhood)
 *   node scripts/local-neighborhood.mjs --dry  → ask Claude and print the drafted questions; save nothing to `games`
 * Needs the Supabase keys and ANTHROPIC_API_KEY. The call counts against the
 * fact sheets' $10 monthly cap. Prints a summary line of counts, ids and
 * dollars; only the dry run also prints the questions. Exits 1 when a step failed.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { FIRST_NEWSROOM } from "../src/lib/newsrooms.js";
import { draftLocalNeighborhood, neighborhoodReportLine, neighborhoodQuestionLines } from "../src/lib/localNeighborhood.js";

const dryRun = process.argv.includes("--dry");
const db = supabaseAdmin();
const { client } = await lessonClient(db, FIRST_NEWSROOM, "local-neighborhood"); // follows the first newsroom's lessons: every drafted game is its own until PP-127
const r = await draftLocalNeighborhood(db, { client, dryRun });
console.log(neighborhoodReportLine(r));
if (dryRun) neighborhoodQuestionLines(r).forEach((l) => console.log(l));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.off || r.failed ? 1 : 0);
