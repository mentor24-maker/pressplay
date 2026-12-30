"use server";
/** The Users page's writes (PP-47): invite, change role, remove access. Each one checks, itself, that the caller is an admin (a server action is a separate request from the page), writes, and reads the result back. Returns { ok, message } or { error } for the page to show. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { adminRefusal, REGISTER_PATH, ACCEPT_PATH } from "@/lib/adminAuth";
import { supabaseSettings, currentUser } from "@/lib/supabaseServer";
import { staffRoleOf } from "@/lib/staffServer";
import { ADMINS_ONLY_MESSAGE, NO_ROLE_MESSAGE, parseAdminEmails } from "@/lib/staffRole";
import { supabaseAnon } from "@/lib/supabaseAnon";
import { isHiddenAccount, hiddenKind, stateKey, NOT_HIDDEN_MESSAGE } from "@/lib/hiddenAccounts";
import { checkInvite, checkChange, normalizeEmail, invitePath, checkSelfInvite, isListedAdmin, LISTED_ADMIN_MESSAGE, readAccount, removeStaffAccess } from "@/lib/staffUsers";

/** { user, supabase } for a signed-in admin, else { error }. */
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

async function allStaff(supabase) {
  const { data, error } = await supabase.from("staff").select("user_id, role");
  if (error) throw new Error(`could not read the staff table: ${error.message}`);
  return data || [];
}

/** Finds an Auth account by email (Supabase has no lookup by email, so it pages through the list). */
async function findAuthUser(supabase, email) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`could not list accounts: ${error.message}`);
    const hit = data.users.find((u) => normalizeEmail(u.email) === email);
    if (hit) return hit;
    if (data.users.length < 200) break;
  }
  return null;
}

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || (host && host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function wrap(fn) {
  try {
    const result = await fn();
    revalidatePath("/admin/users");
    return result;
  } catch (e) {
    return { error: `Something went wrong: ${e.message}` };
  }
}

export async function inviteStaff(_previous, formData) {
  const checked = checkInvite({ email: formData.get("email"), role: formData.get("role") });
  return wrap(async () => {
    const gate = await requireAdmin();
    if (gate.error) return gate;
    if (!checked.ok) return { error: checked.error };
    const { supabase, user } = gate;
    const self = checkSelfInvite(user.email, checked.email);
    if (!self.ok) return { error: self.error };
    const existing = await findAuthUser(supabase, checked.email);
    const staff = await allStaff(supabase);
    const onStaff = !!existing && staff.some((s) => s.user_id === existing.id);
    const roleWords = checked.role === "admin" ? "an admin" : "an editor";
    const redirectTo = `${await origin()}${REGISTER_PATH}`;
    const path = invitePath({ existing, onStaff });
    if (path === "already-staff") {
      return { error: `${checked.email} is already on staff. Use Change role instead.` };
    }
    if (path === "resend") {
      // Invited earlier but never finished (link expired or lost): send the invite again; their staff row and role stay as they are.
      const { error } = await supabase.auth.admin.inviteUserByEmail(checked.email, { redirectTo });
      if (error) return { error: `The invite was not sent again: ${error.message}.` };
      return { ok: true, message: `Invite sent again to ${checked.email}. Their role stays as it was; use Change role to alter it.` };
    }
    if (path === "emailed-link") {
      // A confirmed account proved nothing about who owns this email to us: the staff role waits until they follow an emailed link and choose a new password (PP-60, PP-123).
      const { error: markError } = await supabase.auth.admin.updateUserById(existing.id, { app_metadata: { ...existing.app_metadata, pending_staff_role: checked.role, pending_staff_at: new Date().toISOString() } });
      if (markError) return { error: `The invite was not saved: ${markError.message}.` };
      const { data: back } = await supabase.auth.admin.getUserById(existing.id);
      if (back?.user?.app_metadata?.pending_staff_role !== checked.role) return { error: "The invite could not be read back, so it may not have saved." };
      const mailer = supabaseAnon();
      if (!mailer) return { error: "Supabase is not connected." };
      const { error: mailError } = await mailer.auth.resetPasswordForEmail(checked.email, { redirectTo: `${await origin()}${ACCEPT_PATH}` });
      if (mailError) return { error: `The email was not sent: ${mailError.message}.` };
      return { ok: true, message: `${checked.email} already has an account, so an email was sent. They become ${roleWords} once they follow its link and choose a new password.` };
    }
    let userId;
    let message;
    if (path === "invite-again") {
      // An account that never finished its invite and has no staff row: invite again and give the role.
      const { error } = await supabase.auth.admin.inviteUserByEmail(checked.email, { redirectTo });
      if (error) return { error: `The invite was not sent: ${error.message}.` };
      userId = existing.id;
      message = `Invite sent to ${checked.email} as ${roleWords}.`;
    } else {
      const { data, error } = await supabase.auth.admin.inviteUserByEmail(checked.email, { redirectTo });
      if (error || !data?.user?.id) return { error: `The invite was not sent: ${error?.message || "no account came back"}.` };
      userId = data.user.id;
      message = `Invite sent to ${checked.email} as ${roleWords}.`;
    }
    const { error: writeError } = await supabase.from("staff").insert({ user_id: userId, role: checked.role });
    if (writeError) return { error: `The staff row was not saved: ${writeError.message}. The invite email may already have gone out; fix this and invite again.` };
    const { data: back, error: readError } = await supabase.from("staff").select("role").eq("user_id", userId).maybeSingle();
    if (readError || back?.role !== checked.role) return { error: "The staff row could not be read back, so it may not have saved. Check the list." };
    return { ok: true, message };
  });
}

export async function changeRole(_previous, formData) {
  return change(formData, String(formData.get("role") || ""));
}

export async function removeAccess(_previous, formData) {
  // The page asks in a dialog first; a request that did not come through it is refused, as a player's removal is (PP-83).
  if (formData.get("confirm") !== "yes") return { error: "Confirm the removal first." };
  const result = await change(formData, null);
  // The row is gone after the reload, and its form with it, so show the result on the page instead.
  // Only the person's id goes in the address; the page looks the email up itself, so no email reaches a log or a made-up link's message.
  if (result.ok) redirect(`/admin/users?done=removed&uid=${encodeURIComponent(String(formData.get("user_id") || ""))}`);
  return result;
}

async function change(formData, newRole) {
  const targetId = String(formData.get("user_id") || "");
  return wrap(async () => {
    const gate = await requireAdmin();
    if (gate.error) return gate;
    const { supabase, user } = gate;
    const staff = await allStaff(supabase);
    const verdict = checkChange({ actorId: user.id, targetId, newRole, staff });
    if (!verdict.ok) return { error: verdict.error };
    if (newRole === null) {
      // Reads the account, withdraws any waiting staff offer, then removes the staff row, each read back (PP-86).
      return removeStaffAccess({ supabase, targetId, adminEmailsSetting: process.env.STAFF_ADMIN_EMAILS });
    }
    if (newRole !== "admin") {
      // Demoting someone the STAFF_ADMIN_EMAILS setting makes an admin would report success and change nothing; if the account cannot be read, change nothing.
      const read = await readAccount(supabase, targetId);
      if (read.error) return { error: `Nothing was changed. The account could not be read (${read.error}). Try again.` };
      if (isListedAdmin(read.account?.email, process.env.STAFF_ADMIN_EMAILS)) return { error: LISTED_ADMIN_MESSAGE };
    }
    const { error } = await supabase.from("staff").update({ role: newRole }).eq("user_id", targetId);
    if (error) return { error: `The role was not changed: ${error.message}` };
    const { data: back, error: readError } = await supabase.from("staff").select("role").eq("user_id", targetId).maybeSingle();
    if (readError || back?.role !== newRole) return { error: "The new role could not be read back. Check the list." };
    return { ok: true, message: `Role changed to ${newRole}.` };
  });
}

/**
 * PP-145: clear an account that is on neither the Users nor the Players page, so its email can register again.
 * Re-checks, on the server and right now, that the account has no profile, no staff row and no listed-admin email: a player
 * (even one who is also staff) is never deleted from here, because deleting an account also deletes its profile, answers, points and badges.
 */
export async function removeHiddenAccount(_previous, formData) {
  if (formData.get("confirm") !== "yes") return { error: "Confirm the removal first." };
  const id = String(formData.get("user_id") || "");
  return wrap(async () => {
    const gate = await requireAdmin();
    if (gate.error) return gate;
    const { supabase, user } = gate;
    if (!id) return { error: "That request was not understood." };
    if (id === user.id) return { error: "You cannot remove your own account." };
    const read = await readAccount(supabase, id);
    if (read.error) return { error: `Nothing was removed. The account could not be read (${read.error}). Try again.` };
    if (!read.account) return { error: NOT_HIDDEN_MESSAGE };
    const { data: profile, error: profileError } = await supabase.from("profiles").select("id").eq("id", id).maybeSingle();
    if (profileError) return { error: `Nothing was removed. The profile could not be read: ${profileError.message}` };
    const { data: staffRow, error: staffError } = await supabase.from("staff").select("user_id").eq("user_id", id).maybeSingle();
    if (staffError) return { error: `Nothing was removed. The staff list could not be read: ${staffError.message}` };
    // Saved play data cascades away with the account: count it on the server; if it cannot be read, remove nothing.
    let hasData = false;
    for (const [table, column] of [["game_answers", "player_id"], ["point_events", "player_id"], ["player_badges", "player_id"]]) {
      const { data: found, error: dataError } = await supabase.from(table).select(column).eq(column, id).limit(1);
      if (dataError) return { error: `Nothing was removed. The saved play data (${table}) could not be read: ${dataError.message}` };
      if (found && found.length) hasData = true;
    }
    const hidden = isHiddenAccount({
      account: read.account,
      hasProfile: !!profile,
      staffIds: new Set(staffRow ? [id] : []),
      adminEmails: parseAdminEmails(process.env.STAFF_ADMIN_EMAILS),
    });
    if (!hidden) return { error: NOT_HIDDEN_MESSAGE };
    // The question the admin answered described a state; if the account has changed since, refuse so they see the new state first.
    if (String(formData.get("state") || "") !== stateKey(hiddenKind(read.account), hasData)) {
      return { error: "Nothing was removed. This account changed since the page loaded. Reload the page and look again." };
    }
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error) return { error: `The account was not removed: ${error.message}` };
    const back = await readAccount(supabase, id);
    if (back.error) return { error: `The account may be removed, but that could not be confirmed (${back.error}). Reload the page and check the list.` };
    if (back.account) return { error: "The account was not removed: it is still there after the change. Check the list." };
    return { ok: true, message: "Account removed. That email can register again." };
  });
}
