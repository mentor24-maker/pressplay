/**
 * A signed-in player's own What Happens Next? picks and points (PP-108), for the page to show on any device.
 * Never cached and never shared: it answers only for the signed-in player, about the games named in `?ids=`.
 * Someone signed out gets { signedIn: false } and nothing else.
 *
 * POST moves the answers this browser saved as a visitor to the signed-in player's account and pays what they earn,
 * so a visitor who registers after a result is recorded is still paid. It also pays any decided question named in
 * `?ids=` that the player has a pick on but no points for, so a payment that failed once is tried again.
 * It never saves a new pick.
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
  return reply(200, { signedIn: true, player: playerId, picks: mine.picks, points: mine.points, total: mine.total });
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
  const pageIds = parseIds(new URL(request.url).searchParams.get("ids") ?? "") ?? [];
  const cookie = request.cookies.get(VISITOR_COOKIE)?.value;
  let moved = [];
  if (isVisitorId(cookie) && process.env.VERCEL_ENV !== "preview") {
    const claimed = await claimVisitorAnswers(admin, playerId, cookie).catch((e) => ({ error: e.message }));
    if (claimed.error) {
      console.error(`A visitor's answers could not join the account: ${claimed.error}`);
      return reply(503, { error: "not available" });
    }
    moved = claimed.gameIds;
  }
  // Pay what the answers that just joined earned, and also any decided question on the page the player has a pick on but
  // no points for: a payment that failed once, after the answers had already moved, would otherwise never be tried again.
  // Paying is safe to repeat: a player already paid for a result gets nothing more.
  const toPay = [...new Set([...moved, ...pageIds])];
  if (toPay.length > 0 && process.env.VERCEL_ENV !== "preview") {
    // Paid after the reply is sent, as the answer route does; a failure is logged and the daily catch-up finishes it.
    after(async () => {
      const awarded = await awardPlayer(admin, playerId, toPay);
      if (awarded.error) console.error(`Points for a player's picks were not awarded: ${awarded.error}`);
      else if (awarded.errors?.length) console.error(`Some points were not awarded: ${awarded.errors.join("; ")}`);
    });
  }
  return reply(200, { signedIn: true, moved: moved.length });
}
