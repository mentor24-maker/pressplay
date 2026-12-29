"use server";
/** Training the AI (PP-111): save a rating, and add, change, switch, delete or update the lessons. Each checks the sign-in and the staff role itself (PP-46), since a server action is a separate request, and returns { error } or { message }; never throws. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffOf } from "@/lib/staffServer";
import { canApprove } from "@/lib/staffRole";
import { kindLabel, saveRating } from "@/lib/gameFeedback";
import { addLesson, editLesson, switchLesson, deleteLesson, refreshLessons } from "@/lib/gameLessons";
import { refreshIfDue } from "./refresh";

/** `change(supabase, userId, newsroomId)` returns { error } or { message }. */
async function asStaff(change) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  try {
    const user = await currentUser();
    if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
    const supabase = supabaseAdmin();
    if (!supabase) return { error: "Supabase is not connected." };
    const { role, newsroomId } = await staffOf(user, supabase); // the newsroom comes from the signed-in person, never from the form (PP-126)
    if (!canApprove(role)) return { error: role ? "Your role may not train the AI." : "Your account has no staff role." };
    const res = await change(supabase, user.id, newsroomId);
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
  return asStaff(async (supabase, userId, newsroomId) => {
    const gameId = field(formData, "id");
    const res = await saveRating(supabase, {
      newsroomId, gameId, itemKey: field(formData, "item"), userId,
      rating: field(formData, "rating"), reasons: formData.getAll("reason"), note: field(formData, "note"),
    });
    if (!res.ok) return { error: res.error };
    revalidatePath(`/admin/games/${Number(gameId)}`);
    const started = await refreshIfDue(supabase, newsroomId, res.kind);
    return { message: started ? `Rating saved. The AI is updating its lessons for ${kindLabel(res.kind)} now.` : "Rating saved." };
  });
}

export async function addLessonAction(_prev, formData) {
  return asStaff(async (supabase, userId, newsroomId) => said(await addLesson(supabase, newsroomId, { kind: field(formData, "kind"), text: field(formData, "text"), userId }), "Lesson added. The next game follows it."));
}
export async function editLessonAction(_prev, formData) {
  return asStaff(async (supabase, _userId, newsroomId) => said(await editLesson(supabase, newsroomId, field(formData, "id"), field(formData, "text")), "Lesson saved."));
}
export async function switchLessonAction(_prev, formData) {
  const on = field(formData, "enabled") === "yes";
  return asStaff(async (supabase, _userId, newsroomId) => said(await switchLesson(supabase, newsroomId, field(formData, "id"), on), on ? "On. The next game follows it." : "Off. The AI no longer follows it."));
}
export async function deleteLessonAction(_prev, formData) {
  return asStaff(async (supabase, _userId, newsroomId) => said(await deleteLesson(supabase, newsroomId, field(formData, "id")), "Deleted."));
}
export async function refreshLessonsAction(_prev, formData) {
  return asStaff(async (supabase, _userId, newsroomId) => {
    const res = await refreshLessons(supabase, newsroomId, field(formData, "kind"));
    if (!res.ok) return { error: res.error };
    return { message: res.added ? `Updated: ${res.added} ${res.added === 1 ? "lesson" : "lessons"} from your newsroom's feedback.` : "The AI found nothing new to learn yet. Notes and reasons help it most." };
  });
}
