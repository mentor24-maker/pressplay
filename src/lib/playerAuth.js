/**
 * PressPlay Today — player accounts (PP-60).
 *
 * Readers register to play. A player is a Supabase Auth account plus a row in
 * `profiles`; it is never staff (staff come only from an invite, or the
 * STAFF_ADMIN_EMAILS setting, see staffRole.js).
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */
export const MIN_PASSWORD_LENGTH = 8;
export const WRONG_LOGIN_MESSAGE = "Email or password is wrong.";
export const EMAIL_TAKEN_MESSAGE = "That email is already registered. Try signing in instead.";
export const PLAYER_COOKIE_HINT = "sb-"; // Supabase's sign-in cookies start with this

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

/** The registration form's values: { ok: true, email, displayName } or { ok: false, error }. */
export function checkRegistration({ displayName, email, password, again }) {
  const name = typeof displayName === "string" ? displayName.trim().replace(/\s+/g, " ") : "";
  if (!name) return { ok: false, error: "Enter a display name." };
  if (name.length > 40) return { ok: false, error: "Use a display name of 40 characters or fewer." };
  const mail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return { ok: false, error: "Enter a valid email address." };
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password !== again) return { ok: false, error: "The two passwords do not match." };
  return { ok: true, email: mail, displayName: name };
}

/** The sign-in form's values: { ok: true, email } or { ok: false, error }. */
export function checkLogin({ email, password }) {
  const mail = normalizeEmail(email);
  if (!mail || typeof password !== "string" || !password) return { ok: false, error: WRONG_LOGIN_MESSAGE };
  return { ok: true, email: mail };
}

/** Did Supabase refuse the new account because the email already has one? */
export function isEmailTaken(error) {
  if (!error) return false;
  const text = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return text.includes("email_exists") || text.includes("already") || text.includes("registered");
}

/** The name to show in the header for a signed-in user: their display name, else the start of their email. */
export function playerName(user) {
  if (!user) return "";
  const meta = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim() : "";
  if (meta) return meta;
  return typeof user.email === "string" ? user.email.split("@")[0] : "";
}

/** A player account is never staff: true when the account has no staff role (the same rule the admin gate runs). */
export function isPlayerOnly(role) {
  return !role;
}

/** Does this request carry a Supabase sign-in cookie? Used so public pages only pay for a session refresh when someone is signed in. */
export function hasSessionCookie(cookieNames) {
  return Array.isArray(cookieNames) && cookieNames.some((n) => typeof n === "string" && n.startsWith(PLAYER_COOKIE_HINT));
}
