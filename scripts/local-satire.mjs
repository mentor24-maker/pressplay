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
import { newsroomFromArgs } from "../src/lib/newsrooms.js";
import { draftLocalSatire, satireReportLine } from "../src/lib/localSatire.js";

let newsroomId;
try { newsroomId = newsroomFromArgs(process.argv); } catch (e) { console.error(e.message); process.exit(2); }
console.log(`Newsroom ${newsroomId}${process.argv.some((a) => a.startsWith("--newsroom")) ? "" : " (the first newsroom, since --newsroom was left out)"}`);
const dryRun = process.argv.includes("--dry");
const db = supabaseAdmin();
const { client } = await lessonClient(db, newsroomId, "local-satire");
const r = await draftLocalSatire(db, { client, newsroomId, dryRun });
console.log(satireReportLine(r));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.off || r.failed ? 1 : 0);
