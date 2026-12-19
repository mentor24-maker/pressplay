"use server";
/** The Players page's writes (PP-62): block, unblock, remove. Each checks, itself, that the caller is an admin (a server action is a separate request from the page), checks the target is a registered player and not staff, makes the change, and reads it back. Returns { ok, message } or { error }. */
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { ADMINS_ONLY_MESSAGE, NO_ROLE_MESSAGE, parseAdminEmails } from "@/lib/staffRole";
import { isPlayerAccount, parseAction, stuck, failureMessage, successMessage, isUserNotFound, BLOCK_FOR, NOT_A_PLAYER_MESSAGE } from "@/lib/adminPlayers";

async function requireAdmin() {
  const settings = supabaseSettings();
  if (!settings.url || !settings.anonKey) return { error: "Supabase is not connected." };
  const user = await currentUser();
  if (adminRefusal({ ...settings, user })) return { error: "Sign-in required." };
  const supabase = supabaseAdmin();
  if (!supabase) return { error: "Supabase is not connected." };
  const role = await staffRoleOf(user, supabase);
  if (role !== "admin") return { error: role ? ADMINS_ONLY_MESSAGE : NO_ROLE_MESSAGE };
  return { user, supabase };
}

/** Is this id a registered player right now (a profile, no staff row, not a listed admin email)? */
async function checkPlayer(supabase, id) {
  const { data, error } = await supabase.auth.admin.getUserById(id);
  if (error || !data?.user) return { error: error ? `Could not read that account: ${error.message}` : NOT_A_PLAYER_MESSAGE };
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id").eq("id", id).maybeSingle();
  if (profileError) return { error: `Could not read the profile: ${profileError.message}` };
  const { data: staffRow, error: staffError } = await supabase.from("staff").select("user_id").eq("user_id", id).maybeSingle();
  if (staffError) return { error: `Could not read the staff list: ${staffError.message}` };
  const player = isPlayerAccount({
    account: data.user,
    hasProfile: !!profile,
    staffIds: new Set(staffRow ? [id] : []),
    adminEmails: parseAdminEmails(process.env.STAFF_ADMIN_EMAILS),
  });
  return player ? { account: data.user } : { error: NOT_A_PLAYER_MESSAGE };
}

export async function playerAction(_previous, formData) {
  const action = parseAction(String(formData.get("action") || ""));
  const id = String(formData.get("user_id") || "");
  try {
    if (!action || !id) return { error: "That request was not understood." };
    const gate = await requireAdmin();
    if (gate.error) return gate;
    const { supabase } = gate;
    if (action === "remove" && formData.get("confirm") !== "yes") return { error: "Confirm the removal first." };
    const target = await checkPlayer(supabase, id);
    if (target.error) return target;

    if (action === "remove") {
      const { error } = await supabase.auth.admin.deleteUser(id); // the profile goes with the account
      if (error) return { error: `The player was not removed: ${error.message}` };
    } else {
      const { error } = await supabase.auth.admin.updateUserById(id, { ban_duration: action === "block" ? BLOCK_FOR : "none" });
      if (error) return { error: `The player was not ${action === "block" ? "blocked" : "unblocked"}: ${error.message}` };
    }
    const { data: back, error: backError } = await supabase.auth.admin.getUserById(id);
    if (backError && !(action === "remove" && isUserNotFound(backError))) return { error: `${failureMessage(action)} (the check failed: ${backError.message})` };
    if (!stuck(action, backError ? null : back?.user || null)) return { error: failureMessage(action) };
    if (action === "remove") {
      const { data: profile, error: profileCheckError } = await supabase.from("profiles").select("id").eq("id", id).maybeSingle();
      if (profileCheckError) return { error: `The account was removed, but the profile check failed: ${profileCheckError.message}. Check the list.` };
      if (profile) return { error: "The account was removed but its profile is still there. Check the list." };
    }
    return { ok: true, message: successMessage(action) };
  } catch (e) {
    return { error: `Something went wrong: ${e.message}` };
  } finally {
    revalidatePath("/admin/players");
  }
}
