#!/usr/bin/env node
/**
 * Draft a "Community Pulse" poll on the top Local story, from the command line (PP-30).
 *   node scripts/local-poll.mjs   → draft one poll with Claude (needs ANTHROPIC_API_KEY), saved as a draft in `games`
 * Prints one line: what it did, the game id, the story's headline and outlet,
 * and dollars, never story text, the question or the AI's reply.
 * Exits 1 when a step failed.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { lessonClient } from "../src/lib/gameLessons.js";
import { draftLocalPoll, pollReportLine } from "../src/lib/localPoll.js";

const supabase = supabaseAdmin();
if (!supabase) {
  console.log("No Supabase env vars found: nothing to read. Copy .env.example to .env.local.");
  process.exit(0);
}

const { client } = await lessonClient(supabase, "local-poll"); // follows the newsroom's lessons (PP-111)
const r = await draftLocalPoll(supabase, { client });
console.log(pollReportLine(r));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.failed ? 1 : 0);
