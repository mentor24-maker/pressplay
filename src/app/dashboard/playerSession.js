/**
 * Who is looking at a dashboard page (PP-129): the signed-in player's id and the server's database client, or the plain
 * sentence to show when that cannot be told. Signed out goes to sign-in and comes back to `next`. Server only.
 */
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";

export async function playerSession(next) {
  const auth = await supabaseServer();
  const admin = supabaseAdmin();
  if (!auth || !admin) return { trouble: "This page is not connected to the database right now." };
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return { trouble: "We could not check that you are signed in." };
  const user = error ? null : data?.user ?? null;
  if (!user) redirect(`/login?next=${next}`);
  return { admin, playerId: user.id };
}
