"use server";
/** Player registration (PP-60): make the account (already confirmed), save and read back the profile row, sign the player in. A profile that did not save undoes the account. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { checkRegistration, isEmailTaken, EMAIL_TAKEN_MESSAGE } from "@/lib/playerAuth";

/** Returns { error } for the page to show, or { done: true, name } once the player is registered and signed in. */
export async function registerPlayer(_previous, formData) {
  const checked = checkRegistration({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: String(formData.get("password") || ""),
    again: String(formData.get("again") || ""),
  });
  if (!checked.ok) return { error: checked.error };
  const admin = supabaseAdmin();
  const supabase = await supabaseServer();
  if (!admin || !supabase) return { error: "Registration is not available yet: Supabase is not connected." };

  const { data: made, error: makeError } = await admin.auth.admin.createUser({
    email: checked.email,
    password: String(formData.get("password")),
    email_confirm: true,
    user_metadata: { display_name: checked.displayName },
  });
  if (makeError) {
    return { error: isEmailTaken(makeError) ? EMAIL_TAKEN_MESSAGE : `The account was not created: ${makeError.message}.` };
  }
  const id = made?.user?.id;
  if (!id) return { error: "The account was not created: Supabase sent nothing back. Please try again." };

  // Save the profile and read it back; if either fails, remove the account so nothing half-made is left.
  const { error: saveError } = await admin.from("profiles").upsert({ id, display_name: checked.displayName });
  let saved = null;
  if (!saveError) {
    const { data } = await admin.from("profiles").select("id, display_name").eq("id", id).maybeSingle();
    saved = data;
  }
  if (saveError || !saved || saved.display_name !== checked.displayName) {
    const { error: undoError } = await admin.auth.admin.deleteUser(id);
    const why = saveError ? saveError.message : "it could not be read back";
    return {
      error: `Your profile was not saved (${why}), so no account was made.${undoError ? " Cleaning up the account failed too; tell the site team." : ""} Please try again.`,
    };
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({ email: checked.email, password: String(formData.get("password")) });
  if (signInError) return { error: "Your account was made, but signing you in failed. Please sign in from the Sign in page." };
  return { done: true, name: checked.displayName };
}
