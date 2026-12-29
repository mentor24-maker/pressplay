/**
 * Vercel Cron endpoint: GET /api/cron/drafters/<name> (PP-67)
 * One address per game drafter, scheduled in vercel.json (12:00 to 12:30 UTC,
 * five minutes apart), so each run has its own time limit and one failure
 * never stops the others. Drafts only: nothing is published until staff
 * approve it in Admin > Games. Spends money, so it REFUSES without CRON_SECRET.
 * Answers with counts, ids and dollars only, never story text; a failed
 * drafter answers 500 with ok:false so Vercel's cron log marks it failed.
 * Each newsroom drafts its own games (PP-137): this address runs the first
 * newsroom itself and sends one request to itself, `?newsroom=<id>`, for each
 * other newsroom, so each run has its own time limit. The follow-up carries
 * CRON_SECRET and goes only to the site's own address (src/lib/drafterNewsrooms.js).
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cronRefusal } from "@/lib/cronAuth";
import { drafterFor, runDrafter } from "@/lib/drafterCron";
import { FIRST_NEWSROOM } from "@/lib/newsrooms";
import { recordRun } from "@/lib/drafterRuns";
import { runAllNewsrooms, requestedNewsroom, newsroomExists } from "@/lib/drafterNewsrooms";

// Must stay above RUN_BUDGET_MS (270 s) in src/lib/localPredict.js.
export const maxDuration = 300;

/** Run one newsroom's drafter here and leave its record for the admin dashboard (PP-69); a failed write is said, never a quiet success. */
async function runAndRecord(db, drafter, newsroomId) {
  const r = await runDrafter(drafter, db, { newsroomId });
  const rec = await recordRun(db, drafter, r, { newsroomId });
  return { drafter, newsroomId, ...r, ...(rec.error ? { recordError: rec.error } : {}) };
}

export async function GET(request, { params }) {
  const { drafter } = await params;
  const refusal = cronRefusal(process.env.CRON_SECRET, request.headers.get("authorization"), "this step spends money, so it does not run unprotected");
  if (refusal) return Response.json(refusal.body, { status: refusal.status });
  if (!drafterFor(drafter)) return Response.json({ error: "unknown drafter" }, { status: 404 });
  const db = supabaseAdmin();

  // A follow-up request names one newsroom: run just that one.
  const named = requestedNewsroom(request.url);
  if (named?.error) return Response.json({ error: named.error }, { status: 400 });
  if (named !== null) {
    if (!db || !(await newsroomExists(db, named))) return Response.json({ error: "unknown newsroom" }, { status: 404 });
    const one = await runAndRecord(db, drafter, named);
    return Response.json(one, { status: one.ok && !one.recordError ? 200 : 500 });
  }

  // The timer's own request: the first newsroom here, a follow-up request for each of the others.
  if (!db) {
    const r = await runDrafter(drafter, db, { newsroomId: FIRST_NEWSROOM });
    return Response.json({ drafter, ...r }, { status: 500 });
  }
  const all = await runAllNewsrooms({
    drafter, supabase: db, secret: process.env.CRON_SECRET,
    runOne: (newsroomId) => runAndRecord(db, drafter, newsroomId),
    record: (newsroomId, result) => recordRun(db, drafter, result, { newsroomId }),
  });
  // With one newsroom the answer is the same shape as before.
  const [first, ...rest] = all.results;
  const body = rest.length ? { ...first, drafter, ok: all.ok, newsrooms: all.results } : { drafter, ...first };
  delete body.started;
  return Response.json(body, { status: all.ok ? 200 : 500 });
}
