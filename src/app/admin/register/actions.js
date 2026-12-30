"use server";
/** Finishing an invite (PP-47): confirm the invite link with Supabase, set the chosen password, land in /admin. The only way to a new account is a link an admin's invite created. */
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";
import { checkPassword, hasInviteLink, INVALID_INVITE_MESSAGE, retryAllowed } from "@/lib/staffUsers";

const RETRY_COOKIE = "pp_invite_retry";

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
  const jar = await cookies();
  const { data: opened, error: linkError } = await supabase.auth.verifyOtp({ token_hash, type: "invite" });
  if (linkError) {
    // A used-up link is fine only for a retry by the very session the first try created (its cookie holds that user's id). Anyone else, signed in or not, gets the invalid-link message.
    const { data } = await supabase.auth.getUser();
    if (!retryAllowed(jar.get(RETRY_COOKIE)?.value, data?.user?.id)) return { invalid: true, error: INVALID_INVITE_MESSAGE };
  }
  const { error } = await supabase.auth.updateUser({ password: String(formData.get("password")) });
  if (error) {
    const id = opened?.user?.id;
    if (id) jar.set(RETRY_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin/register", maxAge: 600 });
    return { error: `The password was not saved: ${error.message}. Press the button to try again; if it keeps failing, ask an admin to invite you again.` };
  }
  jar.delete({ name: RETRY_COOKIE, path: "/admin/register" });
  redirect("/admin");
}
