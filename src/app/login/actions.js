"use server";
/** Player sign-in and sign-out (PP-60). */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { checkLogin, WRONG_LOGIN_MESSAGE } from "@/lib/playerAuth";

export async function signInPlayer(_previous, formData) {
  const checked = checkLogin({ email: formData.get("email"), password: String(formData.get("password") || "") });
  if (!checked.ok) return { error: checked.error };
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Sign-in is not available yet: Supabase is not connected." };
  const { error } = await supabase.auth.signInWithPassword({ email: checked.email, password: String(formData.get("password")) });
  if (error) return { error: WRONG_LOGIN_MESSAGE };
  redirect("/games");
}

export async function signOutPlayer() {
  const supabase = await supabaseServer();
  if (supabase) await supabase.auth.signOut();
  redirect("/");
}
