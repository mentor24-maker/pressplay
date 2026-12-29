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
import { newsroomFromArgs } from "../src/lib/newsrooms.js";
import { draftLocalPoll, pollReportLine } from "../src/lib/localPoll.js";

let newsroomId;
try { newsroomId = newsroomFromArgs(process.argv); } catch (e) { console.error(e.message); process.exit(2); }
console.log(`Newsroom ${newsroomId}${process.argv.some((a) => a.startsWith("--newsroom")) ? "" : " (the first newsroom, since --newsroom was left out)"}`);
const supabase = supabaseAdmin();
if (!supabase) {
  console.log("No Supabase env vars found: nothing to read. Copy .env.example to .env.local.");
  process.exit(0);
}

const { client } = await lessonClient(supabase, newsroomId, "local-poll");
const r = await draftLocalPoll(supabase, { client, newsroomId });
console.log(pollReportLine(r));
r.errors.forEach((e) => console.log("  ×", e));
process.exit(r.failed ? 1 : 0);
