/**
 * PressPlay Today — the rules for inviting and managing staff (PP-47).
 *
 * Plain functions, no `@/` imports, so `node --test` can load it. The Users
 * page and its server actions call these before they write anything.
 */
import { createHash } from "node:crypto";
import { ROLES, parseAdminEmails } from "./staffRole.js";

export const MIN_PASSWORD_LENGTH = 8;
export const INVALID_INVITE_MESSAGE = "This invite link is not valid any more. Ask an admin to invite you again.";

/** Lower case, no spaces. */
export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

/** { ok: true, email, role } for a usable invite, else { ok: false, error } in plain words. */
export function checkInvite({ email, role }) {
  const clean = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return { ok: false, error: "Enter a valid email address." };
  if (!ROLES.includes(role)) return { ok: false, error: "Choose a role: admin or editor." };
  return { ok: true, email: clean, role };
}

/** Is this email already on staff? `people` are { email, role } entries. */
export function isAlreadyStaff(email, people) {
  const clean = normalizeEmail(email);
  return !!clean && (people || []).some((p) => normalizeEmail(p.email) === clean);
}

/**
 * May the admin `actorId` change `targetId` to `newRole` (a role, or null to remove access)?
 * `staff` is every staff row as { user_id, role }.
 * Refuses: someone not on staff, no actual change, self-change, and the last admin.
 */
export function checkChange({ actorId, targetId, newRole, staff }) {
  if (newRole !== null && !ROLES.includes(newRole)) return { ok: false, error: "Choose a role: admin or editor." };
  const target = (staff || []).find((s) => s.user_id === targetId);
  if (!target) return { ok: false, error: "That person is not on staff." };
  if (newRole === target.role) return { ok: false, error: `That person is already ${newRole === "admin" ? "an admin" : "an editor"}.` };
  if (targetId === actorId) {
    return { ok: false, error: newRole === null ? "You cannot remove your own access. Ask another admin." : "You cannot change your own role. Ask another admin." };
  }
  if (target.role === "admin" && newRole !== "admin") {
    const admins = staff.filter((s) => s.role === "admin").length;
    if (admins <= 1) return { ok: false, error: "That is the last admin. Make someone else an admin first." };
  }
  return { ok: true };
}

/** "Invited" until the person has signed in once, else "Active". */
export function staffState(authUser) {
  return authUser && authUser.last_sign_in_at ? "Active" : "Invited";
}

/** The password the register form sent: { ok: true } or { ok: false, error }. */
export function checkPassword(password, again) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password !== again) return { ok: false, error: "The two passwords do not match." };
  return { ok: true };
}

/** Does the register address carry what an invite link carries? (The link itself is checked by Supabase.) */
export function hasInviteLink({ token_hash, type }) {
  return typeof token_hash === "string" && token_hash.length > 0 && type === "invite";
}

/** An account whose email is not confirmed has not accepted its invite, so it has no password yet: inviting it again sends a fresh invite email. A confirmed account (even one made by hand, or never signed in) cannot be invited again; it takes the "has an account" path. */
export function needsInviteAgain(authUser) {
  return !!authUser && !authUser.email_confirmed_at;
}

/** Is this email an admin through the STAFF_ADMIN_EMAILS setting (which a staff row cannot override down)? */
export function isListedAdmin(email, setting) {
  const clean = normalizeEmail(email);
  return !!clean && parseAdminEmails(setting).includes(clean);
}

/** Refuses an admin inviting their own email (a staff row would override their STAFF_ADMIN_EMAILS admin role). */
export function checkSelfInvite(actorEmail, inviteEmail) {
  if (normalizeEmail(actorEmail) && normalizeEmail(actorEmail) === normalizeEmail(inviteEmail)) {
    return { ok: false, error: "That is your own email address. You cannot invite yourself." };
  }
  return { ok: true };
}

export const LISTED_ADMIN_MESSAGE = "That person is an admin through the STAFF_ADMIN_EMAILS setting, so changing their role or removing them here would do nothing. Change that setting instead.";

/** May the register retry go ahead? Only for the very session the first try created: the cookie it set holds that user's id. */
export function retryAllowed(cookieUserId, sessionUserId) {
  return typeof cookieUserId === "string" && cookieUserId.length > 0 && cookieUserId === sessionUserId;
}

/** The retry cookie's value: the account id and a hash of the very link that opened its session, so a different (dead) link can never ride on that session. */
export function retryCookieFor(userId, tokenHash) {
  return `${userId}.${createHash("sha256").update(String(tokenHash)).digest("hex")}`;
}

/** What accepting an offer sends to Supabase to clear it. Supabase MERGES app_metadata: a field left out stays, only a field sent as null is deleted. */
export const OFFER_CLEARED = { pending_staff_role: null, pending_staff_at: null, player: false };

const LINK_METHODS = ["otp", "recovery", "magiclink"];

/** Was this session opened by an emailed link a few minutes ago (and not by typing a password)? `claims` are the session's verified claims; `nowSeconds` is the time in seconds. */
export function sessionOpenedByLink(claims, nowSeconds, windowSeconds = 600) {
  const amr = Array.isArray(claims?.amr) ? claims.amr.filter((a) => a && typeof a.timestamp === "number") : [];
  if (!amr.length) return false;
  const newest = amr.reduce((a, b) => (b.timestamp > a.timestamp ? b : a));
  return LINK_METHODS.includes(newest.method) && nowSeconds - newest.timestamp >= 0 && nowSeconds - newest.timestamp <= windowSeconds;
}

/** Is this Supabase Auth error a passing fault (network down, rate-limited, a 5xx) rather than a verdict on the link? */
export function isTransientAuthError(error) {
  if (!error) return false;
  const status = error.status;
  return error.name === "AuthRetryableFetchError" || status === 0 || status === 429 || status >= 500;
}

/**
 * Opens an emailed recovery link, shared by accepting a staff offer and by resetting a password (PP-140).
 * `supabase` is the cookie-bound client, `retryCookieValue` is the value of the retry cookie (or undefined).
 * Returns { id } for the account the link belongs to, { retry: true } when Supabase had a passing fault (the link may be fine: keep the form), or { invalid: true }. A used-up link is fine only for a
 * retry by the very session the link opened (the cookie holds that user's id and a hash of this very link), and only when that session
 * came from the link, never from a typed password.
 */
export async function openRecoveryLink({ supabase, tokenHash, retryCookieValue, nowSeconds = Math.floor(Date.now() / 1000) }) {
  const { data: opened, error: linkError } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
  const id = opened?.user?.id;
  if (!linkError && id) return { id };
  if (isTransientAuthError(linkError)) return { retry: true };
  const { data, error: userError } = await supabase.auth.getUser();
  const { data: claimed, error: claimsError } = await supabase.auth.getClaims();
  if (isTransientAuthError(userError) || isTransientAuthError(claimsError)) return { retry: true };
  if (!retryAllowed(retryCookieValue, data?.user?.id ? retryCookieFor(data.user.id, tokenHash) : undefined) || !sessionOpenedByLink(claimed?.claims, nowSeconds)) return { invalid: true };
  return { id: data.user.id };
}

/** Reads one Auth account. { account } (null when the account no longer exists) or { error } in plain words. `supabase` is the admin client. */
export async function readAccount(supabase, userId) {
  const { data, error } = await supabase.auth.admin.getUserById(userId);
  if (error) {
    if (error.status === 404 || error.code === "user_not_found") return { account: null };
    return { error: error.message || "unknown error" };
  }
  return { account: data?.user || null };
}

const STILL_THERE = "Nothing was removed.";

/**
 * Remove a person's staff access (PP-86). Order matters, so a failure never strands anyone:
 * 1. read the account (an error stops everything and nothing is removed);
 * 2. withdraw a waiting staff offer and read it back (if that fails the staff row stays, so the person stays on the list and Remove Access can be pressed again);
 * 3. delete the staff row and read it back (if that fails, the offer is already withdrawn, and pressing Remove Access again finishes the job).
 * "Access removed" comes back only when the row is gone and no offer is waiting, both read back.
 * Returns { ok: true, message } or { error }.
 */
export async function removeStaffAccess({ supabase, targetId, adminEmailsSetting }) {
  const read = await readAccount(supabase, targetId);
  if (read.error) return { error: `${STILL_THERE} The account could not be read (${read.error}). Try again.` };
  const account = read.account;
  if (account && isListedAdmin(account.email, adminEmailsSetting)) return { error: LISTED_ADMIN_MESSAGE };

  const meta = account?.app_metadata;
  let withdrew = false;
  if (meta && meta.pending_staff_role) {
    // Supabase MERGES app_metadata: a field left out stays, only a field sent as null is deleted.
    const { error: clearError } = await supabase.auth.admin.updateUserById(targetId, { app_metadata: { pending_staff_role: null, pending_staff_at: null } });
    if (clearError) return { error: `${STILL_THERE} Their waiting staff offer could not be withdrawn (${clearError.message}), so they are still on the list. Try again.` };
    const back = await readAccount(supabase, targetId);
    if (back.error || back.account?.app_metadata?.pending_staff_role) {
      return { error: `${STILL_THERE} The withdrawal of their waiting staff offer could not be confirmed, so they are still on the list. Try again.` };
    }
    withdrew = true;
  }

  const gone = withdrew
    ? "Their waiting staff offer is withdrawn, but their staff row is still there. Press Remove Access again to finish."
    : `${STILL_THERE} Their staff row is still there. Try again.`;
  const { error } = await supabase.from("staff").delete().eq("user_id", targetId);
  if (error) return { error: `${gone} (${error.message})` };
  const { data: left, error: readError } = await supabase.from("staff").select("user_id").eq("user_id", targetId).maybeSingle();
  if (left) return { error: `${gone} The removal could not be confirmed.` };
  if (readError) {
    // The delete reported success but the check could not be read: the row is most likely gone, so never say it is still there.
    const offer = withdrew ? " Their waiting staff offer is withdrawn." : "";
    return { error: `Access was probably removed, but that could not be confirmed (${readError.message}).${offer} Reload the page and check the list.` };
  }
  return { ok: true, message: "Access removed. Their account stays, but every admin page now refuses them." };
}

/**
 * PP-123: which path an invite takes. `existing` is the Auth account for the email (or null); `onStaff` is whether it has a staff row.
 * "new" (no account: invite email, staff row now), "already-staff", "resend" (on staff but never finished: invite email again),
 * "invite-again" (account never confirmed, no staff row: invite email, staff row now), or
 * "emailed-link" (any confirmed account with no staff row, however it was made: save the offer, email a link, write the row only when the link is followed).
 */
export function invitePath({ existing, onStaff }) {
  if (!existing) return "new";
  if (onStaff) return needsInviteAgain(existing) ? "resend" : "already-staff";
  return needsInviteAgain(existing) ? "invite-again" : "emailed-link";
}
