/**
 * Vercel Cron endpoint: GET /api/cron/drafters/<name> (PP-67)
 * One address per game drafter, scheduled in vercel.json (12:00 to 12:30 UTC,
 * five minutes apart), so each run has its own time limit and one failure
 * never stops the others. Drafts only: nothing is published until staff
 * approve it in Admin > Games. Spends money, so it REFUSES without CRON_SECRET.
 * Answers with counts, ids and dollars only, never story text; a failed
 * drafter answers 500 with ok:false so Vercel's cron log marks it failed.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cronRefusal } from "@/lib/cronAuth";
import { drafterFor, runDrafter } from "@/lib/drafterCron";

// Must stay above RUN_BUDGET_MS (270 s) in src/lib/localPredict.js.
export const maxDuration = 300;

export async function GET(request, { params }) {
  const { drafter } = await params;
  const refusal = cronRefusal(process.env.CRON_SECRET, request.headers.get("authorization"), "this step spends money, so it does not run unprotected");
  if (refusal) return Response.json(refusal.body, { status: refusal.status });
  if (!drafterFor(drafter)) return Response.json({ error: "unknown drafter" }, { status: 404 });
  const r = await runDrafter(drafter, supabaseAdmin());
  return Response.json({ drafter, ...r }, { status: r.ok ? 200 : 500 });
}
