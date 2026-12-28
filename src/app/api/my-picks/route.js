/**
 * A signed-in player's own What Happens Next? picks and points (PP-108), for the page to show on any device.
 * Never cached and never shared: it answers only for the signed-in player, about the games named in `?ids=`.
 * Someone signed out gets { signedIn: false } and nothing else.
 *
 * POST moves the answers this browser saved as a visitor to the signed-in player's account and pays what they earn,
 * so a visitor who registers after a result is recorded is still paid. It never saves a new pick.
 */
import { NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { sameSite } from "@/lib/gameEvents";
import { awardPlayer } from "@/lib/pointsEarned";
import { isVisitorId, VISITOR_COOKIE } from "@/lib/gameAnswers";
import { parseIds, myPicks, claimVisitorAnswers } from "@/lib/myPicks";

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
  return reply(200, { signedIn: true, picks: mine.picks, points: mine.points, total: mine.total });
}

export async function POST(request) {
  if (!sameSite(request.headers.get("origin"), request.headers.get("host"))) return reply(403, { error: "wrong site" });
  const admin = supabaseAdmin();
  const auth = await supabaseServer();
  if (!admin || !auth) return reply(503, { error: "not connected" });
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return reply(503, { error: "sign-in check unavailable" });
  const playerId = (!error && data?.user?.id) || null;
  if (!playerId) return reply(200, { signedIn: false });
  const cookie = request.cookies.get(VISITOR_COOKIE)?.value;
  if (!isVisitorId(cookie) || process.env.VERCEL_ENV === "preview") return reply(200, { signedIn: true, moved: 0 });
  const claimed = await claimVisitorAnswers(admin, playerId, cookie).catch((e) => ({ error: e.message }));
  if (claimed.error) {
    console.error(`A visitor's answers could not join the account: ${claimed.error}`);
    return reply(503, { error: "not available" });
  }
  if (claimed.gameIds.length > 0) {
    // Paid after the reply is sent, as the answer route does; a failure is logged and the daily catch-up finishes it.
    after(async () => {
      const awarded = await awardPlayer(admin, playerId, claimed.gameIds);
      if (awarded.error) console.error(`Points for a visitor's answers were not awarded: ${awarded.error}`);
      else if (awarded.errors?.length) console.error(`Some points were not awarded: ${awarded.errors.join("; ")}`);
    });
  }
  return reply(200, { signedIn: true, moved: claimed.gameIds.length });
}
