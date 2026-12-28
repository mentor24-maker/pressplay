/**
 * Vercel Cron endpoint: GET /api/cron/points (PP-109)
 * Schedule lives in vercel.json (once a day, after midnight Mountain time in summer and winter).
 * Pays every registered player what they are owed from their saved answers (src/lib/pointsCatchUp.js).
 * It writes to many players' totals, so it REFUSES to run when CRON_SECRET is not set or does not match.
 * `?report=1` pays nothing and writes nothing: it answers with what a run would pay now, by rule.
 * Answers with counts only, never a name or an email; a failed run answers 500 so Vercel's log marks it failed.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cronRefusal } from "@/lib/cronAuth";
import { catchUp } from "@/lib/pointsCatchUp";

// Must stay above RUN_BUDGET_MS (240 s) in src/lib/pointsCatchUp.js.
export const maxDuration = 300;

export async function GET(request) {
  const refusal = cronRefusal(process.env.CRON_SECRET, request.headers.get("authorization"), "this step changes players' points, so it does not run unprotected");
  if (refusal) return Response.json(refusal.body, { status: refusal.status });
  const report = new URL(request.url).searchParams.get("report") === "1";
  const r = await catchUp(supabaseAdmin(), { report });
  // The carry-on marker holds a player id: it stays in the private run record, never in this answer.
  const { next, ...counts } = r;
  return Response.json({ ...counts, report: String(r.report ?? "").replace(/ next:[0-9a-f-]{36}$/, "") }, { status: r.ok && !r.recordError ? 200 : 500 });
}
