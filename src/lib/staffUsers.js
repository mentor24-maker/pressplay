/**
 * PressPlay Today — the rules for inviting and managing staff (PP-47).
 *
 * Plain functions, no `@/` imports, so `node --test` can load it. The Users
 * page and its server actions call these before they write anything.
 */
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
