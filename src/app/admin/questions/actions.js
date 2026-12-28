"use server";
/** The Reader Questions page's one write (PP-99): change a question's status. Checks the sign-in and the staff role itself (a server action is a separate request), and returns { error } or { message }, never throws. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { canSee } from "@/lib/staffRole";
import { STATUS_LABELS, setQuestionStatus } from "@/lib/readerQuestions";

export async function changeQuestionStatus(_prev, formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  const role = await staffRoleOf(user, supabase);
  if (!canSee(role, "questions")) return { error: role ? "Your role may not change questions." : "Your account has no staff role." };
  const id = formData.get("id");
  const status = formData.get("status");
  let res;
  try {
    res = await setQuestionStatus(supabase, typeof id === "string" ? id : "", typeof status === "string" ? status : "");
  } catch (e) {
    return { error: `Could not change the question: ${e?.message || "unknown error"}` };
  }
  if (!res.ok) return { error: res.error };
  revalidatePath("/admin/questions");
  return { message: `Marked ${STATUS_LABELS[res.status]}.` };
}
