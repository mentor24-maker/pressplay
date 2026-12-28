/** Records one anonymous click on a story's link to its outlet (PP-97). What is kept, and the daily limit: src/lib/storyClicks.js. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { parseClick, sameSite, saveClick } from "@/lib/storyClicks";

const reply = (status) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (!sameSite(request.headers.get("origin"), request.headers.get("host"))) return reply(403);
  if (Number(request.headers.get("content-length")) > 1000) return reply(400);
  const click = parseClick(await request.text().catch(() => ""));
  if (!click) return reply(400);
  if (process.env.VERCEL_ENV === "preview") return reply(204); // trying out a preview must not count as a reader
  const supabase = supabaseAdmin();
  if (!supabase) return reply(503);
  const saved = await saveClick(supabase, click).catch((e) => ({ ok: false, error: e.message }));
  if (!saved.ok) console.error(`A story click was not recorded: ${saved.error}`);
  else if (saved.full) console.error("Story clicks reached the day's limit; this one was not recorded.");
  return reply(saved.ok ? 204 : 503);
}
