/** Who is signed in, for the site header (PP-60): { name } or { name: null }. Never cached; sends no email or id. The name is the one saved in `profiles`, not the account's editable metadata. */
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { playerName } from "@/lib/playerAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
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
