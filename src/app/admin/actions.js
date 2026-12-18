"use server";
/** The admin Games page's one write (PP-37): approve a drafted Know Your City quiz. Checks the sign-in itself, since a server action is a separate request. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { approveKnowYourCity, PAGE_PATH } from "@/lib/knowYourCity";

export async function approveQuiz(formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) throw new Error("Supabase is not connected.");
  if (adminRefusal({ ...settings, user: await currentUser() })) throw new Error("Sign-in required.");
  const supabase = supabaseAdmin();
  if (!supabase) throw new Error("Supabase is not connected.");
  const res = await approveKnowYourCity(supabase, formData.get("id"));
  if (!res.ok) throw new Error(res.error);
  revalidatePath(PAGE_PATH);
  revalidatePath("/admin/games");
  revalidatePath("/admin");
}
