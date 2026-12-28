"use server";
/** The Community Events page's one write (PP-100): approve or decline an event. Checks the sign-in and the staff role itself (a server action is a separate request), and returns { error } or { message }, never throws. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { canSee } from "@/lib/staffRole";
import { STATUS_LABELS, setEventStatus } from "@/lib/communityEvents";

export async function decideEvent(_prev, formData) {
  try {
    const settings = supabaseSettings();
    if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
    const user = await currentUser();
    if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
    const supabase = supabaseAdmin();
    if (!supabase) return { error: "Supabase is not connected." };
    const role = await staffRoleOf(user, supabase);
    if (!canSee(role, "events")) return { error: role ? "Your role may not decide events." : "Your account has no staff role." };
    const id = formData.get("id");
    const status = formData.get("status");
    const res = await setEventStatus(supabase, typeof id === "string" ? id : "", typeof status === "string" ? status : "");
    if (!res.ok) return { error: res.error };
    revalidatePath("/admin/events");
    revalidatePath("/events");
    return { message: `Marked ${STATUS_LABELS[res.status]}.` };
  } catch (e) {
    return { error: `Could not change the event: ${e?.message || "unknown error"}` };
  }
}
