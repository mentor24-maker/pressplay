/** Who is signed in, for the site header (PP-60): { name } or { name: null }. Never cached; sends no email or id. The name is the one saved in `profiles`, not the account's editable metadata. */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { playerName, authCheckOutcome, isPlayerAccount, KNOWN_PLAYER_COOKIE, KNOWN_PLAYER_DAYS } from "@/lib/playerAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  // Not currentUser(): that turns every error into "signed out", and a signed-in player would then be told to register whenever Supabase hiccups (PP-61).
  const supabase = await supabaseServer();
  let user = null;
  if (supabase) {
    const { data, error } = await supabase.auth.getUser();
    if (error && authCheckOutcome(error) === "unavailable") {
      const res = NextResponse.json({ error: "sign-in check unavailable" }, { status: 503 });
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
    user = error ? null : data?.user ?? null;
  }
  let saved = null;
  const admin = user ? supabaseAdmin() : null;
  if (admin) {
    const { data } = await admin.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
    saved = data?.display_name ?? null;
  }
  // PP-147: remember that a player has signed in on this browser, so the header can offer Login instead of Register. The cookie holds only "1".
  const signedInPlayer = !!user && isPlayerAccount(user);
  const known = signedInPlayer || (await cookies()).get(KNOWN_PLAYER_COOKIE)?.value === "1";
  const res = NextResponse.json({ name: user ? playerName(user, saved) : null, known });
  if (signedInPlayer) {
    res.cookies.set(KNOWN_PLAYER_COOKIE, "1", {
      httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/",
      maxAge: KNOWN_PLAYER_DAYS * 24 * 60 * 60,
    });
  }
  res.headers.set("Cache-Control", "no-store");
  return res;
}
