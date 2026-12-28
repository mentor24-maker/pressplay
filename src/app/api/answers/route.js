/**
 * Saves a player's answer and says how everyone answered (PP-104). The figures
 * go to registered players only; the rules are in src/lib/gameAnswers.js.
 * The reply to everyone, signed in or not, carries the right answer for the one
 * question just answered (PP-105): the game pages hold none until then.
 * Sending the same answer again changes nothing, so the page repeats it after
 * someone registers, to join their answers to the account and get the figures.
 * A signed-in player's answer then earns points (PP-107, src/lib/pointsEarned.js).
 */
import { NextResponse, after } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { sameSite } from "@/lib/gameEvents";
import { todayMountain } from "@/lib/whatHappensNext";
import { awardPlayer } from "@/lib/pointsEarned";
import { parseAnswer, answerQuestion, signInChanged, EXPECT_HEADER, publicReply, isVisitorId, VISITOR_COOKIE, VISITOR_COOKIE_DAYS } from "@/lib/gameAnswers";

const reply = (status, body) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (!sameSite(request.headers.get("origin"), request.headers.get("host"))) return reply(403, { error: "wrong site" });
  if (Number(request.headers.get("content-length")) > 1000) return reply(400, { error: "bad answer" });
  const answer = parseAnswer(await request.text().catch(() => ""));
  if (!answer) return reply(400, { error: "bad answer" });

  const admin = supabaseAdmin();
  const auth = await supabaseServer();
  if (!admin || !auth) return reply(503, { error: "not connected" });
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return reply(503, { error: "sign-in check unavailable" });
  const playerId = (!error && data?.user?.id) || null;
  // The page says who it made the pick for (What Happens Next?, PP-108): if the sign-in has changed, nothing is saved.
  if (signInChanged(request.headers.get(EXPECT_HEADER), playerId)) return reply(409, { error: "the sign-in changed" });

  const cookie = request.cookies.get(VISITOR_COOKIE)?.value;
  const known = isVisitorId(cookie) ? cookie : null;
  const visitor = known || (playerId ? null : crypto.randomUUID());
  const save = process.env.VERCEL_ENV !== "preview"; // trying out a preview must not count as a player
  const result = await answerQuestion(admin, answer, { playerId, visitor, save, today: todayMountain() }).catch((e) => ({ error: e.message }));
  if (result.missing) return reply(404, { error: "that question is not being played" });
  if (result.error) {
    console.error(`A game answer was not saved: ${result.error}`);
    return reply(503, { error: "not saved" });
  }
  if (result.full) console.error(`Answers without an account for game ${answer.gameId} reached the day's limit; this one was not saved.`);

  if (playerId && save) {
    // Points are worked out AFTER the reply is sent, so a slow or stalled points read can never hold up or lose the reply
    // (the page gives up after 15 seconds). A failure is logged and never changes anything the player sees;
    // the daily catch-up pays what was missed.
    const paid = result.paid ?? null;
    after(async () => {
      const awarded = await awardPlayer(admin, playerId, paid);
      if (awarded.error) console.error(`Points for a game answer were not awarded (game ${answer.gameId}): ${awarded.error}`);
      else if (awarded.errors?.length) console.error(`Some points were not awarded (game ${answer.gameId}): ${awarded.errors.join("; ")}`);
    });
  }

  const res = reply(200, publicReply(result, !!playerId));
  if (!playerId && !known && save) {
    res.cookies.set(VISITOR_COOKIE, visitor, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: VISITOR_COOKIE_DAYS * 86400 });
  }
  return res;
}
