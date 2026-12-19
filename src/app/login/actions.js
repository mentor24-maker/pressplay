"use server";
/** Player sign-in and sign-out (PP-60). */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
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
    const { data: row } = await admin.from("profiles").select("id").eq("id", user.id).maybeSingle();
    if (!row) {
      const name = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim().slice(0, 40) : "";
      await admin.from("profiles").upsert({ id: user.id, display_name: name || checked.email.split("@")[0] });
    }
  }
  redirect(safeReturnPath(formData.get("next")));
}

/** Signs out; the header (a client component) then refreshes itself. */
export async function signOutPlayer() {
  const supabase = await supabaseServer();
  if (supabase) await supabase.auth.signOut();
  return { done: true };
}
