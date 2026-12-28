/**
 * A signed-in player's own What Happens Next? picks and points (PP-108), for the page to show on any device.
 * Never cached and never shared: it answers only for the signed-in player, about the games named in `?ids=`.
 * Someone signed out gets { signedIn: false } and nothing else.
 */
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { parseIds, myPicks } from "@/lib/myPicks";

export const dynamic = "force-dynamic";

const reply = (status, body) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request) {
  const ids = parseIds(new URL(request.url).searchParams.get("ids") ?? "");
  if (!ids) return reply(400, { error: "bad request" });
  const admin = supabaseAdmin();
  const auth = await supabaseServer();
  if (!admin || !auth) return reply(503, { error: "not connected" });
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return reply(503, { error: "sign-in check unavailable" });
  const playerId = (!error && data?.user?.id) || null;
  if (!playerId) return reply(200, { signedIn: false });
  const mine = await myPicks(admin, playerId, ids).catch((e) => ({ error: e.message }));
  if (mine.error) {
    console.error(`A player's picks could not be read: ${mine.error}`);
    return reply(503, { error: "not available" });
  }
  return reply(200, { signedIn: true, picks: mine.picks, points: mine.points });
}
