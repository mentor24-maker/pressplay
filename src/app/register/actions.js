"use server";
/** Player registration (PP-60): make the account (already confirmed), save and read back the profile row, sign the player in. A profile that did not save undoes the account. */
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseServer } from "@/lib/supabaseServer";
import { headers } from "next/headers";
import { after } from "next/server";
import { checkRegistration, isEmailTaken, isNameTaken, isStaffEmail, signupBrake, EMAIL_TAKEN_MESSAGE, NAME_TAKEN_MESSAGE, STAFF_EMAIL_MESSAGE } from "@/lib/playerAuth";
import { nameInUse } from "@/lib/profileSettings";
import { sendWelcomeEmail } from "@/lib/welcomeEmail";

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
  // The attempt is counted here, before any wait, so sign-ups sent at the same moment cannot all see an empty count.
  // It is taken back below if the name is taken or cannot be checked: those attempts must not use up the sign-ups.
  const ipBraked = signupBrake({ fromIp: countFromIp(ip).length, lastHour: 0 });
  if (ipBraked) return { error: ipBraked };
  const stamp = Date.now();
  countFromIp(ip).push(stamp);
  const takeBack = () => {
    const list = recentByIp.get(ip) || []; // read now: countFromIp replaces the stored list on every call
    const at = list.indexOf(stamp);
    if (at !== -1) list.splice(at, 1);
  };

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: lastHour, error: countError } = await admin.from("profiles").select("id", { count: "exact", head: true }).gte("created_at", hourAgo);
  if (countError || lastHour === null) {
    takeBack();
    return { error: "Registration is not available right now (the sign-up count could not be read). Please try again soon." };
  }
  const braked = signupBrake({ fromIp: 0, lastHour });
  if (braked) {
    takeBack();
    return { error: braked };
  }

  // Is the name free? Asked before the account is made; the database's own unique rule settles two registrations at the same moment (below).
  const used = await nameInUse(admin, checked.displayName);
  if (used.error) {
    takeBack();
    return { error: "Registration is not available right now (the name could not be checked). Please try again soon." };
  }
  if (used.taken) {
    takeBack();
    return { error: NAME_TAKEN_MESSAGE };
  }

  const { data: made, error: makeError } = await admin.auth.admin.createUser({
    email: checked.email,
    password: String(formData.get("password")),
    email_confirm: true,
    user_metadata: { display_name: checked.displayName },
    app_metadata: { player: true }, // only the master key can write this; it keeps the account from becoming staff by email
  });
  if (makeError) {
    if (isEmailTaken(makeError)) return { error: EMAIL_TAKEN_MESSAGE, emailTaken: true };
    return { error: `The account was not created: ${makeError.message}.` };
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
  // PP-141: tell the player their account was made. It is sent after the answer goes back, so a slow mail service can never hold up or hide a
  // registration that worked; a failure is only logged (a fixed phrase, never the error's message, which could hold a key).
  after(async () => {
    try {
      const mail = await sendWelcomeEmail({ to: checked.email });
      if (!mail.sent) console.warn(`welcome email not sent: ${mail.why}`);
    } catch (e) {
      console.warn(`welcome email not sent (${e && e.name ? e.name : "Error"})`);
    }
  });
  return { done: true, name: checked.displayName };
}
