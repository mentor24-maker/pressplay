"use server";
/** The Stories page's writes (PP-56): hide a story from the public site, or show it again. Checks the sign-in and the staff role itself (a server action is a separate request), and returns { error } or { message }, never throws. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { canApprove } from "@/lib/staffRole";
import { setStoryHidden } from "@/lib/adminStories";

async function run(hide, formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  const role = await staffRoleOf(user, supabase);
  if (!canApprove(role)) return { error: role ? "Your role may not hide stories." : "Your account has no staff role." };
  const guid = formData.get("guid");
  let res;
  try {
    res = await setStoryHidden(supabase, typeof guid === "string" ? guid : "", hide);
  } catch (e) {
    return { error: `Could not change the story: ${e?.message || "unknown error"}` };
  }
  if (!res.ok) return { error: res.error };
  revalidatePath("/admin/stories");
  revalidatePath("/");
  revalidatePath("/[slug]", "page");
  return { message: hide ? "Hidden from the public site." : "Shown again." };
}

export async function hideStoryAction(_prev, formData) { return run(true, formData); }
export async function unhideStoryAction(_prev, formData) { return run(false, formData); }
