"use server";
/** Accepting a staff role from a player account (PP-60): the emailed link proves who owns the address, a new password locks out whoever made the account, and only then does the staff row get written. */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { checkPassword, INVALID_INVITE_MESSAGE } from "@/lib/staffUsers";
import { pendingStaffRole } from "@/lib/playerAuth";

export async function accept(_previous, formData) {
  const supabase = await supabaseServer();
  const admin = supabaseAdmin();
  if (!supabase || !admin) return { error: "Supabase is not connected." };
  const token_hash = String(formData.get("token_hash") || "");
  if (!token_hash) return { invalid: true, error: INVALID_INVITE_MESSAGE };
  const checked = checkPassword(String(formData.get("password") || ""), String(formData.get("again") || ""));
  if (!checked.ok) return { error: checked.error }; // checked before the link is used up
  const { data: opened, error: linkError } = await supabase.auth.verifyOtp({ token_hash, type: "recovery" });
  const id = opened?.user?.id;
  if (linkError || !id) return { invalid: true, error: INVALID_INVITE_MESSAGE };
  // Read the offer with the master key, never from the signed-in session's copy.
  const { data: account } = await admin.auth.admin.getUserById(id);
  const role = pendingStaffRole(account?.user);
  if (!role) return { invalid: true, error: "There is no staff offer waiting on this account. Ask an admin to invite you again." };
  const { error: pwError } = await supabase.auth.updateUser({ password: String(formData.get("password")) });
  if (pwError) return { error: `The password was not saved: ${pwError.message}. Ask an admin to invite you again.` };
  const { error: writeError } = await admin.from("staff").upsert({ user_id: id, role });
  if (writeError) return { error: `The staff role was not saved: ${writeError.message}. Ask an admin to invite you again.` };
  const { data: back } = await admin.from("staff").select("role").eq("user_id", id).maybeSingle();
  if (back?.role !== role) return { error: "The staff role could not be read back. Ask an admin to invite you again." };
  const { pending_staff_role: _gone, ...rest } = account.user.app_metadata || {};
  await admin.auth.admin.updateUserById(id, { app_metadata: { ...rest, player: false } });
  redirect("/admin");
}
