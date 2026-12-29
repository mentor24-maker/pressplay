#!/usr/bin/env node
/**
 * Draft today's "Fact, Fiction, or Satire" round from Local stories (PP-31).
 *   node scripts/local-satire.mjs        → ask Claude, save one draft round to `games` (type satire, status draft)
 *   node scripts/local-satire.mjs --dry  → ask Claude and check the round; save nothing to `games`
 * Needs the Supabase keys and ANTHROPIC_API_KEY. The call counts against the
 * fact sheets' $10 monthly cap. Prints one line of counts, ids and dollars,
 * never story text or the AI's headlines. Exits 1 when it did not run or a
 * step failed.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { FIRST_NEWSROOM } from "../src/lib/newsrooms.js";
import { draftLocalSatire, satireReportLine } from "../src/lib/localSatire.js";

const dryRun = process.argv.includes("--dry");
const db = supabaseAdmin();
const { client } = await lessonClient(db, FIRST_NEWSROOM, "local-satire"); // follows the first newsroom's lessons: every drafted game is its own until PP-127
const r = await draftLocalSatire(db, { client, dryRun });
console.log(satireReportLine(r));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.off || r.failed ? 1 : 0);
