"use server";
/** The admin Games page's one write (PP-37): approve a drafted Know Your City quiz. Checks the password itself, since a server action is a separate request. */
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { approveKnowYourCity, PAGE_PATH } from "@/lib/knowYourCity";

export async function approveQuiz(formData) {
  if (adminRefusal(process.env.ADMIN_SECRET, (await headers()).get("authorization"))) {
    throw new Error("Password required.");
  }
  const supabase = supabaseAdmin();
  if (!supabase) throw new Error("Supabase is not connected.");
  const res = await approveKnowYourCity(supabase, formData.get("id"));
  if (!res.ok) throw new Error(res.error);
  revalidatePath(PAGE_PATH);
  revalidatePath("/admin/games");
  revalidatePath("/admin");
}
