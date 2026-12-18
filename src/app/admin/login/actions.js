"use server";
/** Staff sign-in and sign-out (PP-45), through Supabase Auth; the session lives in a cookie. */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { LOGIN_PATH, safeNext } from "@/lib/adminAuth";

/** Form action for the login page. Returns { error } for the page to show; on success redirects. */
export async function signIn(_previous, formData) {
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Supabase is not connected." };
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: "Email or password is wrong." };
  redirect(safeNext(String(formData.get("next") || "")));
}

export async function signOut() {
  const supabase = await supabaseServer();
  if (supabase) await supabase.auth.signOut();
  redirect(LOGIN_PATH);
}
