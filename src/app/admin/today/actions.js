"use server";
/** Today's Five save (PP-52). Checks the sign-in and the staff role itself (a server action is a separate request), then saves through src/lib/adminTodaysFive.js, which checks the picks, writes and reads back. Returns { error } or { message } and never throws. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { pageRefusal } from "@/lib/staffRole";
import { savePicks, mountainDay } from "@/lib/adminTodaysFive";
import { SLOTS } from "@/lib/todaysFive";

export async function savePicksAction(_prev, formData) {
  try {
    const settings = supabaseSettings();
    if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
    const user = await currentUser();
    if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
    const supabase = supabaseAdmin();
    if (!supabase) return { error: "Supabase is not connected." };
    const role = await staffRoleOf(user, supabase);
    const refusal = pageRefusal(role, "today");
    if (refusal) return { error: refusal };

    const guids = Array.from({ length: SLOTS }, (_, i) => {
      const v = formData.get(`slot${i + 1}`);
      return typeof v === "string" ? v : "";
    });
    const now = new Date();
    const res = await savePicks(supabase, { day: mountainDay(now), guids, userId: user.id, now: now.getTime() });
    if (!res.ok) return { error: res.error, problems: res.problems, values: guids, nonce: Date.now() };
    revalidatePath("/admin/today");
    return { message: "Saved." };
  } catch (e) {
    return { error: `Could not save: ${e?.message || "unknown error"}` };
  }
}
