/** Who is signed in, for the site header (PP-60): { name } or { name: null }. Never cached; sends no email or id. */
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/supabaseServer";
import { playerName } from "@/lib/playerAuth";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  const res = NextResponse.json({ name: user ? playerName(user) : null });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
