"use server";
/** Player sign-in and sign-out (PP-60). */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { freeNeutralName, nameInUse } from "@/lib/profileSettings";
import { checkDisplayName, checkLogin, isWrongLogin, safeReturnPath, WRONG_LOGIN_MESSAGE, SIGNIN_TROUBLE_MESSAGE } from "@/lib/playerAuth";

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
    const { data: row } = await admin.from("profiles").select("id, display_name").eq("id", user.id).maybeSingle();
    if (!row || !String(row.display_name || "").trim()) {
      // Never any part of the email: the name they registered with if it is still free, else a neutral "Player 4821".
      const wanted = checkDisplayName(user.user_metadata?.display_name);
      const taken = wanted.ok ? await nameInUse(admin, wanted.name, user.id) : null;
      const name = wanted.ok && taken && taken.taken === false ? wanted.name : await freeNeutralName(admin);
      if (name) {
        const { error: saveError } = await admin.from("profiles").upsert({ id: user.id, display_name: name });
        if (saveError) console.error(`A missing display name could not be saved at sign-in: ${saveError.message}`);
      }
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
