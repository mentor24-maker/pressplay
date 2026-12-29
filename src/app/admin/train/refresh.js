/** Updates a game's lessons by itself once enough new feedback is in (PP-111). Not a server action: only the actions that save feedback call it, after they have checked the sign-in and the role. */
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { isDue, newFeedbackCount, refreshLessons } from "@/lib/gameLessons";
import { needNewsroom } from "@/lib/newsrooms";

/** `newsroomId` is the newsroom whose feedback was just saved: its count and its lessons only. `added` is how many pieces of feedback were just saved. Returns true when an update was started; it runs after the page has answered, so nobody waits for it. Never throws: the feedback is saved either way, and the lessons page has a button for it. */
export async function refreshIfDue(supabase, newsroomId, kind, added = 1) {
  needNewsroom(newsroomId);
  try {
    if (!isDue(await newFeedbackCount(supabase, newsroomId, kind), added)) return false;
    after(async () => {
      const res = await refreshLessons(supabase, newsroomId, kind);
      if (!res.ok) console.error(`Game lessons (${kind}): ${res.error}`);
      revalidatePath("/admin/train", "layout");
    });
    return true;
  } catch (e) {
    console.error(`Game lessons (${kind}): could not tell whether an update is due: ${e?.message}`);
    return false;
  }
}
