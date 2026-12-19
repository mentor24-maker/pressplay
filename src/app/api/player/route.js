/** Who is signed in, for the site header (PP-60): { name } or { name: null }. Never cached; sends no email or id. The name is the one saved in `profiles`, not the account's editable metadata. */
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { playerName, authCheckOutcome } from "@/lib/playerAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  // Not currentUser(): that turns every error into "signed out", and the Register to Play box would then lock signed-in players out whenever Supabase hiccups (PP-61).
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
  const res = NextResponse.json({ name: user ? playerName(user, saved) : null });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
