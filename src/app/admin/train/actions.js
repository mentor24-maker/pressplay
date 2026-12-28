"use server";
/** Training the AI (PP-111): save a rating, and add, change, switch, delete or update the lessons. Each checks the sign-in and the staff role itself (PP-46), since a server action is a separate request, and returns { error } or { message }; never throws. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { canApprove } from "@/lib/staffRole";
import { kindLabel, saveRating } from "@/lib/gameFeedback";
import { addLesson, editLesson, switchLesson, deleteLesson, refreshLessons } from "@/lib/gameLessons";
import { refreshIfDue } from "./refresh";

/** `change(supabase, userId)` returns { error } or { message }. */
async function asStaff(change) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  try {
    const user = await currentUser();
    if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
    const supabase = supabaseAdmin();
    if (!supabase) return { error: "Supabase is not connected." };
    const role = await staffRoleOf(user, supabase);
    if (!canApprove(role)) return { error: role ? "Your role may not train the AI." : "Your account has no staff role." };
    const res = await change(supabase, user.id);
    revalidatePath("/admin/train", "layout");
    return res;
  } catch (e) {
    return { error: `That did not work: ${e?.message || "unknown error"}` };
  }
}
const said = (res, message) => (res.ok ? { message } : { error: res.error });
const field = (formData, name) => {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
};

export async function rateAction(_prev, formData) {
  return asStaff(async (supabase, userId) => {
    const gameId = field(formData, "id");
    const res = await saveRating(supabase, {
      gameId, itemKey: field(formData, "item"), userId,
      rating: field(formData, "rating"), reasons: formData.getAll("reason"), note: field(formData, "note"),
    });
    if (!res.ok) return { error: res.error };
    revalidatePath(`/admin/games/${Number(gameId)}`);
    const started = await refreshIfDue(supabase, res.kind);
    return { message: started ? `Rating saved. The AI is updating its lessons for ${kindLabel(res.kind)} now.` : "Rating saved." };
  });
}

export async function addLessonAction(_prev, formData) {
  return asStaff(async (supabase, userId) => said(await addLesson(supabase, { kind: field(formData, "kind"), text: field(formData, "text"), userId }), "Lesson added. The next game follows it."));
}
export async function editLessonAction(_prev, formData) {
  return asStaff(async (supabase) => said(await editLesson(supabase, field(formData, "id"), field(formData, "text")), "Lesson saved."));
}
export async function switchLessonAction(_prev, formData) {
  const on = field(formData, "enabled") === "yes";
  return asStaff(async (supabase) => said(await switchLesson(supabase, field(formData, "id"), on), on ? "On. The next game follows it." : "Off. The AI no longer follows it."));
}
export async function deleteLessonAction(_prev, formData) {
  return asStaff(async (supabase) => said(await deleteLesson(supabase, field(formData, "id")), "Deleted."));
}
export async function refreshLessonsAction(_prev, formData) {
  return asStaff(async (supabase) => {
    const res = await refreshLessons(supabase, field(formData, "kind"));
    if (!res.ok) return { error: res.error };
    return { message: res.added ? `Updated: ${res.added} ${res.added === 1 ? "lesson" : "lessons"} from your newsroom's feedback.` : "The AI found nothing new to learn yet. Notes and reasons help it most." };
  });
}
