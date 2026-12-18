"use server";
/** The Games manager's writes (PP-48): publish, unpublish, retire. Each checks the sign-in and the staff role itself (PP-46), since a server action is a separate request, and throws the plain error on failure. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { canApprove } from "@/lib/staffRole";
import { publishGame, unpublishGame, retireGame } from "@/lib/adminGames";
import { PAGE_PATH } from "@/lib/knowYourCity";

async function run(change, formData) {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) throw new Error("Supabase is not connected.");
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) throw new Error("Sign-in required.");
  const supabase = supabaseAdmin();
  if (!supabase) throw new Error("Supabase is not connected.");
  const role = await staffRoleOf(user, supabase);
  if (!canApprove(role)) throw new Error(role ? "Your role may not change games." : "Your account has no staff role.");
  const expected = formData.get("status");
  const res = await change(supabase, formData.get("id"), { userId: user.id, expected: typeof expected === "string" && expected ? expected : undefined });
  if (!res.ok) throw new Error(res.error);
  revalidatePath("/admin/games");
  revalidatePath("/admin");
  revalidatePath(PAGE_PATH);
}

export async function publishAction(formData) { return run(publishGame, formData); }
export async function unpublishAction(formData) { return run(unpublishGame, formData); }
export async function retireAction(formData) { return run(retireGame, formData); }
