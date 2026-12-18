"use server";
/** Finishing an invite (PP-47): confirm the invite link with Supabase, set the chosen password, land in /admin. The only way to a new account is a link an admin's invite created. */
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabaseServer";
import { checkPassword, hasInviteLink, INVALID_INVITE_MESSAGE } from "@/lib/staffUsers";

/** Returns { error } (and { invalid: true } when the link itself is no good) for the page to show; on success redirects. */
export async function register(_previous, formData) {
  const supabase = await supabaseServer();
  if (!supabase) return { error: "Supabase is not connected." };
  const token_hash = String(formData.get("token_hash") || "");
  const type = String(formData.get("type") || "");
  if (!hasInviteLink({ token_hash, type })) return { invalid: true, error: INVALID_INVITE_MESSAGE };
  const checked = checkPassword(String(formData.get("password") || ""), String(formData.get("again") || ""));
  if (!checked.ok) return { error: checked.error };
  // Checked before the link is used up, so a typo does not cost the person their invite.
  const { error: linkError } = await supabase.auth.verifyOtp({ token_hash, type: "invite" });
  if (linkError) return { invalid: true, error: INVALID_INVITE_MESSAGE };
  const { error } = await supabase.auth.updateUser({ password: String(formData.get("password")) });
  if (error) return { error: `The password was not saved: ${error.message}. Open the invite link again to retry.` };
  redirect("/admin");
}
