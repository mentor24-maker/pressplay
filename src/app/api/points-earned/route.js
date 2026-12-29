/**
 * What a round has earned, for the game pages to show (PP-132). Read only, and only about the caller's own answers:
 * a signed-in player's come from the points ledger, a visitor's are worked out from the answers under their cookie and the
 * live rules (src/lib/roundPoints.js). `?game=<id>` names the round; without it only the signed-in player's level is sent.
 * The answer route works points out after its reply, so the page asks here once the answer is shown and asks again if an
 * award is not in the ledger yet.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { isVisitorId, VISITOR_COOKIE } from "@/lib/gameAnswers";
import { roundEarnings } from "@/lib/roundPoints";

const reply = (status, body) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request) {
  const raw = request.nextUrl.searchParams.get("game");
  const gameId = raw === null ? null : /^[1-9][0-9]{0,12}$/.test(raw) ? Number(raw) : NaN;
  if (Number.isNaN(gameId)) return reply(400, { error: "bad game" });
  const admin = supabaseAdmin();
  const auth = await supabaseServer();
  if (!admin || !auth) return reply(503, { error: "not connected" });
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return reply(503, { error: "sign-in check unavailable" });
  const playerId = (!error && data?.user?.id) || null;
  const cookie = request.cookies.get(VISITOR_COOKIE)?.value;
  const visitor = !playerId && isVisitorId(cookie) ? cookie : null;
  const result = await roundEarnings(admin, { playerId, visitor, gameId });
  if (result.error) {
    console.error(`The points for a round could not be read: ${result.error}`);
    return reply(503, { error: "not available" });
  }
  return reply(200, result);
}
