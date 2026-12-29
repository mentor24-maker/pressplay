"use server";
/** The settings page's two saves (PP-130). Who is changing is read from the sign-in cookie, never from the form. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { authCheckOutcome } from "@/lib/playerAuth";
import { saveDisplayName, setLeaderboardHidden } from "@/lib/profileSettings";

async function signedInPlayer() {
  const auth = await supabaseServer();
  const admin = supabaseAdmin();
  if (!auth || !admin) return { error: "Settings are not connected to the database right now." };
  const { data, error } = await auth.auth.getUser();
  if (error && authCheckOutcome(error) === "unavailable") return { error: "We could not check that you are signed in. Please try again." };
  const user = error ? null : data?.user ?? null;
  if (!user) return { error: "You are signed out. Please sign in again." };
  return { admin, id: user.id };
}

/** Returns { error } or { done: true, name }. */
export async function changeDisplayName(_previous, formData) {
  const who = await signedInPlayer();
  if (who.error) return { error: who.error };
  const result = await saveDisplayName(who.admin, who.id, formData.get("displayName"));
  if (result.error) return { error: result.error };
  revalidatePath("/dashboard", "layout");
  return { done: true, name: result.name };
}

/** Returns { error } or { done: true, hidden }. The form sends "hide" or "show". */
export async function changeLeaderboard(_previous, formData) {
  const who = await signedInPlayer();
  if (who.error) return { error: who.error };
  const result = await setLeaderboardHidden(who.admin, who.id, formData.get("choice") === "hide");
  if (result.error) return { error: result.error };
  revalidatePath("/dashboard/settings");
  return { done: true, hidden: result.hidden };
}
