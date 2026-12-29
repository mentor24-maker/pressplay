"use server";
/** Accepting a staff role from a player account (PP-60): the emailed link proves who owns the address, a new password locks out whoever made the account, and only then does the staff row get written. */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { checkPassword, INVALID_INVITE_MESSAGE, OFFER_CLEARED, retryAllowed, sessionOpenedByLink } from "@/lib/staffUsers";
import { pendingStaffRole } from "@/lib/playerAuth";

const RETRY_COOKIE = "pp_accept_retry";

export async function accept(_previous, formData) {
  const supabase = await supabaseServer();
  const admin = supabaseAdmin();
  if (!supabase || !admin) return { error: "Supabase is not connected." };
  const token_hash = String(formData.get("token_hash") || "");
  if (!token_hash) return { invalid: true, error: INVALID_INVITE_MESSAGE };
  const checked = checkPassword(String(formData.get("password") || ""), String(formData.get("again") || ""));
  if (!checked.ok) return { error: checked.error }; // checked before the link is used up
  const jar = await cookies();
  const { data: opened, error: linkError } = await supabase.auth.verifyOtp({ token_hash, type: "recovery" });
  let id = opened?.user?.id;
  if (linkError || !id) {
    // A used-up link is fine only for a retry by the very session the link opened (its cookie holds that user's id), and only when that session came from the link, never from a typed password.
    const { data } = await supabase.auth.getUser();
    const { data: claimed } = await supabase.auth.getClaims();
    const same = retryAllowed(jar.get(RETRY_COOKIE)?.value, data?.user?.id);
    if (!same || !sessionOpenedByLink(claimed?.claims, Math.floor(Date.now() / 1000))) return { invalid: true, error: INVALID_INVITE_MESSAGE };
    id = data.user.id;
  }
  // Read the offer with the master key, never from the signed-in session's copy.
  const { data: account } = await admin.auth.admin.getUserById(id);
  const role = pendingStaffRole(account?.user);
  if (!role) return { invalid: true, error: "There is no staff offer waiting on this account. Ask an admin to invite you again." };
  await supabase.auth.signOut({ scope: "others" }); // end any other sign-in on this account before the staff row is written
  const { error: pwError } = await supabase.auth.updateUser({ password: String(formData.get("password")) });
  if (pwError) {
    jar.set(RETRY_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin/accept", maxAge: 600 });
    return { error: `The password was not saved: ${pwError.message}. Try a different password; if it keeps failing, ask an admin to invite you again.` };
  }
  jar.delete(RETRY_COOKIE);
  const { error: writeError } = await admin.from("staff").upsert({ user_id: id, role });
  if (writeError) return { error: `The staff role was not saved: ${writeError.message}. Ask an admin to invite you again.` };
  const { data: back } = await admin.from("staff").select("role").eq("user_id", id).maybeSingle();
  if (back?.role !== role) return { error: "The staff role could not be read back. Ask an admin to invite you again." };
  const { error: clearError } = await admin.auth.admin.updateUserById(id, { app_metadata: OFFER_CLEARED });
  if (clearError) return { error: `The staff role was saved, but the offer could not be cleared from the account (${clearError.message}). Tell an admin before going on.` };
  const { data: after } = await admin.auth.admin.getUserById(id);
  if (pendingStaffRole(after?.user) || after?.user?.app_metadata?.player !== false) return { error: "The staff role was saved, but the offer could not be confirmed cleared from the account. Tell an admin before going on." };
  redirect("/admin");
}
