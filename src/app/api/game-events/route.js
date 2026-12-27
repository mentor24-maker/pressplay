/** Records one anonymous reader event for a sample game (PP-90). What is kept, and the daily limit: src/lib/gameEvents.js. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { parseEvent, sameSite, saveEvent } from "@/lib/gameEvents";

const reply = (status) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (!sameSite(request.headers.get("origin"), request.headers.get("host"))) return reply(403);
  if (Number(request.headers.get("content-length")) > 1000) return reply(400);
  const event = parseEvent(await request.text().catch(() => ""));
  if (!event) return reply(400);
  if (process.env.VERCEL_ENV === "preview") return reply(204); // trying out a preview must not count as a reader
  const supabase = supabaseAdmin();
  if (!supabase) return reply(503);
  const saved = await saveEvent(supabase, event).catch((e) => ({ ok: false, error: e.message }));
  if (!saved.ok) console.error(`A reader event was not recorded: ${saved.error}`);
  else if (saved.full) console.error(`Reader events for ${event.game} reached the day's limit; this one was not recorded.`);
  return reply(saved.ok ? 204 : 503);
}
