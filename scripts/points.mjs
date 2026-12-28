#!/usr/bin/env node
/**
 * The points catch-up from the command line (PP-109).
 *   node scripts/points.mjs            → pay every registered player what they are owed (the same run the daily timer makes, without its time limit)
 *   node scripts/points.mjs --report   → report only: count what it WOULD pay, by rule; writes nothing
 * Prints counts only, never a name, an email or an id.
 */
import { supabaseAdmin } from "../src/lib/supabaseAdmin.js";
import { catchUp } from "../src/lib/pointsCatchUp.js";

const supabase = supabaseAdmin();
if (!supabase) {
  console.log("No Supabase env vars found: nothing to read. Copy .env.example to .env.local.");
  process.exit(0);
}
const report = process.argv.includes("--report");
const r = await catchUp(supabase, { report, budgetMs: Infinity });
console.log(String(r.report).replace(/ next:[0-9a-f-]{36}$/, ""));
r.errors.forEach((e) => console.log("  ×", e));
if (r.recordError) console.log("  × the run could not be recorded:", r.recordError);
process.exit(r.ok && !r.recordError ? 0 : 1);
