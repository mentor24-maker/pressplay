/**
 * Takes one question from the Ask the Newsroom form (PP-99). The rules, the
 * limits and what is kept: src/lib/readerQuestions.js. Nothing a reader types
 * is ever written to a log, and no address is saved.
 */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { BUSY, MAX_BODY, NOT_SENT, PREVIEW, THANKS, checkQuestion, ipBrake, pageHasForm, parseSubmission, sameSite, saveQuestion } from "@/lib/readerQuestions";

const brake = ipBrake(); // this server instance's memory only
const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (!sameSite(request.headers.get("origin"), request.headers.get("host"))) return reply(403, { error: "This form only works from the PressPlay Today site." });
  if (Number(request.headers.get("content-length")) > MAX_BODY) return reply(400, { error: "That is too much to send at once." });
  const sent = parseSubmission(await request.text().catch(() => ""));
  if (!sent) return reply(400, { error: NOT_SENT });
  if (sent.website) return reply(200, { message: THANKS }); // the hidden trap field: only a script fills it in; nothing is saved
  const checked = checkQuestion(sent);
  if (!checked.ok) return reply(400, { error: checked.error });
  if (process.env.VERCEL_ENV === "preview") return reply(503, { error: PREVIEW });
  const supabase = supabaseAdmin();
  if (!supabase) return reply(503, { error: NOT_SENT });
  const found = await pageHasForm(supabase, sent.page).catch((e) => ({ error: e?.message || "unknown" }));
  if (found.error) { console.error("The Ask the Newsroom page could not be checked."); return reply(503, { error: NOT_SENT }); }
  if (!found.ok) return reply(400, { error: "This page does not take questions." });
  const address = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  if (!brake.take(address)) return reply(429, { error: BUSY });
  const saved = await saveQuestion(supabase, checked.value, found.slug).catch(() => ({ ok: false, error: "the save failed" }));
  if (!saved.ok) { console.error(`A reader question was not saved: ${saved.error}`); return reply(503, { error: NOT_SENT }); }
  if (saved.full) { console.error("Reader questions reached the day's limit; this one was not saved."); return reply(429, { error: BUSY }); }
  return reply(200, { message: THANKS });
}
