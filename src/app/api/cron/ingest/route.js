/**
 * Vercel Cron endpoint: GET /api/cron/ingest
 * Schedule lives in vercel.json (every 20 minutes).
 * Protected by CRON_SECRET (Vercel sends it as a Bearer token automatically).
 * REFUSES to run when CRON_SECRET is not set (503, naming the setting), so a
 * forgotten setting never leaves the address open (PP-9). Wrong password: 401.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { ingestAll } from "@/lib/ingest";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { linkEvents } from "@/lib/events";
import { cronRefusal } from "@/lib/cronAuth";

export const maxDuration = 60;

export async function GET(request) {
  const refused = cronRefusal(process.env.CRON_SECRET, request.headers.get("authorization"), "ingestion does not run unprotected");
  if (refused) return Response.json(refused.body, { status: refused.status });
  const file = path.join(process.cwd(), "data", "feeds.json");
  const { feeds } = JSON.parse(readFileSync(file, "utf8"));
  const supabase = supabaseAdmin();
  // fullCopy is counts only; the text itself never leaves the server.
  const { fetched, written, errors, fullCopy, storyCleanUp } = await ingestAll(feeds, supabase);
  // Group the last 48 hours of stories into events (private tables; counts only here).
  let events = null;
  if (supabase) {
    const ev = await linkEvents(supabase);
    errors.push(...ev.errors);
    events = { considered: ev.considered, linked: ev.linked, newEvents: ev.newEvents, failed: ev.failed };
  }
  return Response.json({ ok: true, fetched, written, fullCopy, storyCleanUp, events, dryRun: !supabase, errors });
}
