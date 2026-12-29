"use server";
/** Player sign-in and sign-out (PP-60). */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { repairMissingName } from "@/lib/profileSettings";
import { checkLogin, isWrongLogin, safeReturnPath, WRONG_LOGIN_MESSAGE, SIGNIN_TROUBLE_MESSAGE } from "@/lib/playerAuth";

export async function signInPlayer(_previous, formData) {
  const checked = checkLogin({ email: formData.get("email"), password: String(formData.get("password") || "") });
  if (!checked.ok) return { error: checked.error };
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Sign-in is not available yet: Supabase is not connected." };
  const { data, error } = await supabase.auth.signInWithPassword({ email: checked.email, password: String(formData.get("password")) });
  if (error) return { error: isWrongLogin(error) ? WRONG_LOGIN_MESSAGE : SIGNIN_TROUBLE_MESSAGE };
  // A registration whose cleanup failed can leave an account without its profile row: finish it now.
  const user = data?.user;
  const admin = supabaseAdmin();
  if (user && admin && user.app_metadata?.player === true) {
    await repairMissingName(admin, user);
  }
  redirect(safeReturnPath(formData.get("next")));
}

/** Signs out; the header (a client component) then refreshes itself. */
export async function signOutPlayer() {
  const supabase = await supabaseServer();
  if (supabase) await supabase.auth.signOut();
  return { done: true };
}
