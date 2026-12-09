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
import { draftPredictions, report } from "../src/lib/localPredict.js";

const dryRun = process.argv.includes("--dry");
const r = await draftPredictions(supabaseAdmin(), { dryRun });
report(r).forEach((l) => console.log(l));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.off || r.failed ? 1 : 0);
