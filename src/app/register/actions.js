"use server";
/** Player registration (PP-60): make the account (already confirmed), save and read back the profile row, sign the player in. A profile that did not save undoes the account. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { headers } from "next/headers";
import { checkRegistration, isEmailTaken, isNameTaken, isStaffEmail, signupBrake, EMAIL_TAKEN_MESSAGE, NAME_TAKEN_MESSAGE, STAFF_EMAIL_MESSAGE } from "@/lib/playerAuth";
import { nameInUse } from "@/lib/profileSettings";

// Sign-ups per address in the last 10 minutes, kept in this server instance's memory (a best-effort brake; the site-wide hourly count below is exact).
const recentByIp = new Map();
function countFromIp(ip) {
  const cutoff = Date.now() - 10 * 60 * 1000;
  const times = (recentByIp.get(ip) || []).filter((t) => t > cutoff);
  if (recentByIp.size > 5000) recentByIp.clear(); // clear before setting, so this address keeps its entry
  recentByIp.set(ip, times);
  return times;
}

/** Returns { error } for the page to show, or { done: true, name } once the player is registered and signed in. */
export async function registerPlayer(_previous, formData) {
  const checked = checkRegistration({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: String(formData.get("password") || ""),
    again: String(formData.get("again") || ""),
  });
  if (!checked.ok) return { error: checked.error };
  if (formData.get("website")) return { error: "The account was not created." }; // a hidden field only a script fills in
  if (isStaffEmail(checked.email, process.env.STAFF_ADMIN_EMAILS)) return { error: STAFF_EMAIL_MESSAGE };
  const admin = supabaseAdmin();
  const supabase = await supabaseServer();
  if (!admin || !supabase) return { error: "Registration is not available yet: Supabase is not connected." };

  const h = await headers();
  const ip = (h.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: lastHour, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", hourAgo);
  if (countError || lastHour === null) return { error: "Registration is not available right now (the sign-up count could not be read). Please try again soon." };
  const recent = countFromIp(ip);
  const braked = signupBrake({ fromIp: recent.length, lastHour });
  if (braked) return { error: braked };

  // Is the name free? Asked before the account is made; the database's own unique rule settles two registrations at the same moment (below).
  const used = await nameInUse(admin, checked.displayName);
  if (used.error) return { error: "Registration is not available right now (the name could not be checked). Please try again soon." };
  if (used.taken) return { error: NAME_TAKEN_MESSAGE };
  recent.push(Date.now()); // an attempt counts only once the name is known to be free, so trying taken names never uses up the sign-ups

  const { data: made, error: makeError } = await admin.auth.admin.createUser({
    email: checked.email,
    password: String(formData.get("password")),
    email_confirm: true,
    user_metadata: { display_name: checked.displayName },
    app_metadata: { player: true }, // only the master key can write this; it keeps the account from becoming staff by email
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
    if (!undoError && isNameTaken(saveError)) return { error: NAME_TAKEN_MESSAGE }; // someone saved the same name a moment earlier; the account was removed
    if (undoError) {
      return { error: `Your account was made but your profile did not save (${why}). Sign in from the Sign in page and it will be finished.` };
    }
    return { error: `Your profile was not saved (${why}), so no account was made. Please try again.` };
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({ email: checked.email, password: String(formData.get("password")) });
  if (signInError) return { error: "Your account was made, but signing you in failed. Please sign in from the Sign in page." };
  return { done: true, name: checked.displayName };
}
