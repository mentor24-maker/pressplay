"use server";
/** The Games manager's writes (PP-48): publish, unpublish, retire. Each checks the sign-in and the staff role itself (PP-46), since a server action is a separate request, and returns { error } or { message } (never throws: a production build hides a thrown message, so staff would see a crash page). */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resultMessage } from "@/lib/adminMessages";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffOf } from "@/lib/staffServer";
import { canApprove } from "@/lib/staffRole";
import { publishGame, unpublishGame, retireGame, recordOutcome, editGame, createGame } from "@/lib/adminGames";
import { recordEdits } from "@/lib/gameFeedback";
import { refreshIfDue } from "../train/refresh";
import { runDrafter, STAFF_DRAFTERS } from "@/lib/drafterCron";
import { PAGE_PATH } from "@/lib/knowYourCity";
import { PAGE_PATH as SATIRE_PATH } from "@/lib/factFictionSatire";
import { PAGE_PATH as PREDICT_PATH } from "@/lib/whatHappensNext";
import { PAGE_PATH as NEWS_QUIZ_PATH } from "@/lib/dailyNewsQuiz";

async function run(change, done, formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  let role;
  let newsroomId;
  try {
    ({ role, newsroomId } = await staffOf(user, supabase)); // the newsroom comes from the signed-in person, never from the form (PP-126)
  } catch (e) {
    return { error: `Your account could not be checked: ${e.message}` };
  }
  if (!canApprove(role)) return { error: role ? "Your role may not change games." : "Your account has no staff role." };
  const expected = formData.get("status");
  let res;
  try {
    res = await change(supabase, formData.get("id"), { userId: user.id, newsroomId, expected: typeof expected === "string" && expected ? expected : undefined });
  } catch (e) {
    return { error: `Could not change the game: ${e?.message || "unknown error"}` };
  }
  if (!res.ok) return { error: res.error };
  revalidatePath("/admin/games");
  revalidatePath(`/admin/games/${formData.get("id")}`);
  revalidatePath("/admin");
  revalidatePath(PAGE_PATH);
  revalidatePath(SATIRE_PATH);
  revalidatePath(PREDICT_PATH);
  revalidatePath(NEWS_QUIZ_PATH);
  return typeof done === "function" ? done(res) : { message: done };
}

export async function publishAction(_prev, formData) { return run(publishGame, "Published.", formData); }
export async function unpublishAction(_prev, formData) { return run(unpublishGame, "Unpublished.", formData); }
export async function retireAction(_prev, formData) { return run(retireGame, "Retired.", formData); }

export async function recordOutcomeAction(_prev, formData) {
  const outcome = formData.get("outcome");
  const note = formData.get("note");
  return run(
    (supabase, id, opts) => recordOutcome(supabase, id, { outcome: typeof outcome === "string" ? outcome : undefined, note: typeof note === "string" ? note : "", staffId: opts.userId, newsroomId: opts.newsroomId }),
    (res) => resultMessage(res.payment),
    formData,
  );
}

/** Save an edit to a drafted game (PP-50). Only the form's text fields go to the checker; it refuses anything but a draft or approved game. */
export async function editGameAction(_prev, formData) {
  const fields = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") fields[k] = v;
  let unlearned = "";
  const res = await run(async (supabase, id, opts) => {
    const saved = await editGame(supabase, id, { fields, expected: opts.expected, newsroomId: opts.newsroomId });
    if (!saved.ok) return saved;
    // What an editor changed teaches the AI (PP-111). The edit itself is already saved, so a failure here is said, never undone.
    const kept = await recordEdits(supabase, saved.before, saved.after, { newsroomId: opts.newsroomId, userId: opts.userId });
    if (!kept.ok) unlearned = kept.error;
    else if (kept.count) await refreshIfDue(supabase, opts.newsroomId, kept.kind, kept.count);
    return saved;
  }, "Saved.", formData);
  if (unlearned) return { error: `Your changes are saved, but they were not kept as feedback for the AI: ${unlearned}` };
  // A refused save hands back what was typed, so the form keeps it (React resets a form after its action).
  return res.error ? { ...res, values: fields, nonce: Date.now() } : res;
}

/** Run one of the four playable games' drafters by hand (PP-70). Same checks as the buttons above; the cap and the once-a-day rule stay inside each drafter. */
export async function draftNowAction(_prev, formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  let role;
  let newsroomId;
  try {
    ({ role, newsroomId } = await staffOf(user, supabase)); // the signed-in person's newsroom, never from the form (PP-137)
  } catch (e) {
    return { error: `Your account could not be checked: ${e.message}` };
  }
  if (!canApprove(role)) return { error: role ? "Your role may not change games." : "Your account has no staff role." };
  const name = formData.get("drafter");
  if (typeof name !== "string" || !STAFF_DRAFTERS.some((d) => d.name === name)) return { error: "That is not one of the four game drafters." };
  // Drafts for the signed-in person's newsroom only: its lessons, its once-a-day check, its budget (PP-137).
  const res = await runDrafter(name, supabase, { newsroomId });
  revalidatePath("/admin/games");
  revalidatePath("/admin");
  const detail = res.errors?.length ? ` (${res.errors.join("; ")})` : "";
  if (!res.ok) return { error: `${res.report}${detail}` };
  return { message: res.report };
}

/** Save a hand-written quiz as a draft (PP-74). The form sends its whole state as JSON in `data`; the same sign-in and staff-role checks as the buttons above; never throws. A refused save returns { error }, and the form keeps what was typed. */
export async function createGameAction(_prev, formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  let role;
  let newsroomId;
  try {
    ({ role, newsroomId } = await staffOf(user, supabase)); // the writer's newsroom, never from the form (PP-136)
  } catch (e) {
    return { error: `Your account could not be checked: ${e.message}` };
  }
  if (!canApprove(role)) return { error: role ? "Your role may not change games." : "Your account has no staff role." };
  const raw = formData.get("data");
  let input;
  try {
    input = JSON.parse(typeof raw === "string" ? raw : "");
  } catch {
    return { error: "The form could not be read. Reload the page and try again." };
  }
  let res;
  try {
    res = await createGame(supabase, input, { userId: user.id, newsroomId });
  } catch (e) {
    return { error: `Could not save the game: ${e?.message || "unknown error"}` };
  }
  if (!res.ok) return { error: res.error };
  revalidatePath("/admin/games");
  revalidatePath("/admin");
  redirect(`/admin/games/${res.id}`);
}
