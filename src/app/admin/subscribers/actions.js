"use server";
/** The Subscribers page's one write (PP-101): remove a subscriber for good. Checks the sign-in and the admin role itself (a server action is a separate request from the page), asks for the page's confirmation, reads the table back, and returns { error } or { ok, message }, never throws. The address is never put in an error. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { ADMINS_ONLY_MESSAGE, NO_ROLE_MESSAGE, canSee } from "@/lib/staffRole";
import { removeSubscriber } from "@/lib/subscribers";

async function requireAdmin() {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  const role = await staffRoleOf(user, supabase);
  if (!canSee(role, "subscribers")) return { error: role ? ADMINS_ONLY_MESSAGE : NO_ROLE_MESSAGE };
  return { supabase };
}

export async function removeSubscriberAction(_previous, formData) {
  try {
    const gate = await requireAdmin();
    if (gate.error) return gate;
    if (formData.get("confirm") !== "yes") return { error: "Confirm the removal first." };
    const id = formData.get("id");
    const res = await removeSubscriber(gate.supabase, typeof id === "string" ? id : "");
    if (!res.ok) return { error: `The subscriber was not removed: ${res.error}` };
    return { ok: true, message: "Removed from the list." };
  } catch (e) {
    return { error: `Something went wrong: ${e?.message || "unknown error"}` };
  } finally {
    revalidatePath("/admin/subscribers");
  }
}
