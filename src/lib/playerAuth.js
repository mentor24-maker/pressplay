/**
 * PressPlay Today — player accounts (PP-60).
 *
 * Readers register to play. A player is a Supabase Auth account plus a row in
 * `profiles`; it is never staff (staff come only from an invite, or the
 * STAFF_ADMIN_EMAILS setting, see staffRole.js).
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */
import { ROLES, parseAdminEmails } from "./staffRole.js";

export const MIN_PASSWORD_LENGTH = 8;
export const WRONG_LOGIN_MESSAGE = "Email or password is wrong.";
export const EMAIL_TAKEN_MESSAGE = "That email is already registered. Try signing in instead.";
export const STAFF_EMAIL_MESSAGE = "That email address is kept for staff. Ask an admin to invite you.";
export const TOO_MANY_MESSAGE = "Too many sign-ups right now. Please try again in a little while.";
export const SIGNIN_TROUBLE_MESSAGE = "Sign-in is not working right now. Please try again in a minute.";
export const MAX_SIGNUPS_PER_IP = 5; // per 10 minutes, per server instance
export const MAX_SIGNUPS_PER_HOUR = 60; // across the whole site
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

/** Where sign-in may send a player back to (PP-61): only a path on this site ("/daily-news-quiz"), never another site. Anything else gives the default. */
export function safeReturnPath(value, fallback = "/games") {
  if (typeof value !== "string") return fallback;
  if (!/^\/[A-Za-z0-9\-_/]*$/.test(value) || value.startsWith("//")) return fallback;
  return value;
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

/** The name to show in the header: the display name saved in `profiles` (the player cannot edit that with the public key's account metadata), else the start of their email. */
export function playerName(user, profileName) {
  if (!user) return "";
  const saved = typeof profileName === "string" ? profileName.trim() : "";
  if (saved) return saved;
  return typeof user.email === "string" ? user.email.split("@")[0] : "";
}

/** Was this account made through public registration? app_metadata can only be written with the master key, so a player cannot clear or fake it. */
export function isPlayerAccount(user) {
  return user?.app_metadata?.player === true;
}

/** The staff role an admin offered this player account that it has not accepted yet, or null. */
export const OFFER_DAYS = 7;
export function pendingStaffRole(user, now = Date.now()) {
  const role = user?.app_metadata?.pending_staff_role;
  const at = Date.parse(user?.app_metadata?.pending_staff_at || "");
  if (!ROLES.includes(role) || Number.isNaN(at)) return null; // an offer with no time stamp is treated as expired
  return now - at <= OFFER_DAYS * 24 * 60 * 60 * 1000 ? role : null;
}

/** Is this email on the STAFF_ADMIN_EMAILS list? Players may not register it. */
export function isStaffEmail(email, setting) {
  const mail = normalizeEmail(email);
  return !!mail && parseAdminEmails(setting).includes(mail);
}

/** The brake on sign-ups: null when allowed, else the plain message. `fromIp` and `lastHour` are counts of recent registrations. */
export function signupBrake({ fromIp, lastHour }) {
  if (fromIp >= MAX_SIGNUPS_PER_IP || lastHour >= MAX_SIGNUPS_PER_HOUR) return TOO_MANY_MESSAGE;
  return null;
}

/** Did sign-in fail because the email or password is wrong (as opposed to Supabase being down or rate-limiting)? */
export function isWrongLogin(error) {
  if (!error) return false;
  const text = `${error.code || ""} ${error.message || ""}`.toLowerCase();
  return text.includes("invalid_credentials") || text.includes("invalid login");
}

/** A player account is never staff: true when the account has no staff role (the same rule the admin gate runs). */
export function isPlayerOnly(role) {
  return !role;
}

/** Does this request carry a Supabase sign-in cookie? Used so public pages only pay for a session refresh when someone is signed in. */
export function hasSessionCookie(cookieNames) {
  return Array.isArray(cookieNames) && cookieNames.some((n) => typeof n === "string" && n.startsWith(PLAYER_COOKIE_HINT));
}

/**
 * Did Supabase's sign-in check fail because nobody is signed in ("signed-out"), or because it could not answer ("unavailable": an outage, a timeout, a 429 or a 5xx)? (PP-61)
 * The Register to Play box locks the game only on "signed-out"; "unavailable" lets the player play.
 */
export function authCheckOutcome(error) {
  if (!error) return "ok";
  const status = Number(error.status);
  const text = `${error.name || ""} ${error.code || ""} ${error.message || ""}`.toLowerCase();
  if (text.includes("retryable") || status === 0 || status === 429 || status >= 500) return "unavailable";
  if (text.includes("session missing") || text.includes("sessionmissing") || status === 401 || status === 403) return "signed-out";
  if (/(session_not_found|bad_jwt|user_not_found|invalid jwt|jwt expired|refresh_token)/.test(text)) return "signed-out";
  if (status >= 400 && status < 500) return "signed-out";
  return "unavailable"; // an error we cannot read: never lock a player out on a guess
}

/**
 * Read a /api/player reply (PP-65): { status, name } where status is "signed-in",
 * "signed-out" or "unavailable". Only an OK reply with `name: null` means signed
 * out. A 503, any other non-OK reply, an unreadable body or a thrown fetch means
 * the check failed, never "signed out". `doFetch` is a function that returns the fetch.
 */
export async function checkPlayer(doFetch) {
  const unavailable = { status: "unavailable", name: null };
  try {
    const response = await doFetch();
    if (!response || !response.ok) return unavailable;
    const data = await response.json();
    if (!data || typeof data !== "object") return unavailable;
    if (typeof data.name === "string" && data.name) return { status: "signed-in", name: data.name };
    return data.name === null ? { status: "signed-out", name: null } : unavailable;
  } catch {
    return unavailable;
  }
}
