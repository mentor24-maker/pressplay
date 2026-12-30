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
export const EMAIL_TAKEN_LEAD = "That email already has an account, so no new one was made and the password you just typed was not saved.";
export const EMAIL_TAKEN_MESSAGE = `${EMAIL_TAKEN_LEAD} Sign in with your existing password, or reset it.`;
export const STAFF_EMAIL_MESSAGE = "That email address is kept for staff. Ask an admin to invite you.";
export const TOO_MANY_MESSAGE = "Too many sign-ups right now. Please try again in a little while.";
export const SIGNIN_TROUBLE_MESSAGE = "Sign-in is not working right now. Please try again in a minute.";
export const RESET_SENT_MESSAGE = "If that email has an account, a link to choose a new password is on its way. Check your spam folder too.";
export const RESET_NOT_SENT_MESSAGE = "The email could not be sent right now. Please try again later.";
export const RESET_RETRY_MESSAGE = "Something went wrong on our side, and the password was not saved. Please press Save New Password again. If the link has stopped working, ask for a new one.";
export const RESET_LINK_INVALID_MESSAGE = "This reset link is not valid any more. Ask for a new one.";
export const TOO_MANY_RESETS_MESSAGE = "Too many reset requests right now. Please try again in a little while.";
export const MAX_RESETS_PER_IP = 5; // per 10 minutes, per server instance
export const RESET_PATH = "/reset-password";
export const MAX_SIGNUPS_PER_IP = 5; // per 10 minutes, per server instance
export const MAX_SIGNUPS_PER_HOUR = 60; // across the whole site
export const KNOWN_PLAYER_COOKIE = "pp_known_player"; // PP-147: set once a player account has signed in here; holds only "1"
export const KNOWN_PLAYER_DAYS = 365;
export const PLAYER_COOKIE_HINT = "sb-"; // Supabase's sign-in cookies start with this

export function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export const NAME_TAKEN_MESSAGE = "That name is taken. Please choose another.";
export const NAME_EMAIL_MESSAGE = "A display name cannot look like an email address, because everyone can see it. Please choose another.";

const INVISIBLE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u115F\u1160\u3164\uFFA0\u2800]/gu;

/** A display name as typed: { ok: true, name } with spaces tidied, or { ok: false, error }. One check for registering and for settings. */
export function checkDisplayName(raw) {
  // Invisible characters (zero-width spaces, direction marks, fillers) are removed, so a name cannot look blank or look like another's.
  const tidy = (t) => t.replace(/\s+/g, " ").trim();
  const name = typeof raw === "string" ? tidy(tidy(raw.normalize("NFC")).replace(INVISIBLE, "")) : "";
  if (!name) return { ok: false, error: "Enter a display name." };
  if (name.length > 40) return { ok: false, error: "Use a display name of 40 characters or fewer." };
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(name)) return { ok: false, error: NAME_EMAIL_MESSAGE };
  return { ok: true, name };
}

/** Did the database refuse a name because another player already has it (its unique rule on the lower-cased, trimmed name)? */
export function isNameTaken(error) {
  if (!error) return false;
  const text = `${error.message || ""} ${error.details || ""}`.toLowerCase();
  return String(error.code) === "23505" && text.includes("display_name");
}

/** A name for a player who has none, "Player 4821", made from numbers only so no part of an email is ever shown. `random` returns 0 up to 1. */
export function neutralName(random = Math.random) {
  return `Player ${1000 + Math.floor(random() * 9000)}`;
}

/** The registration form's values: { ok: true, email, displayName } or { ok: false, error }. */
export function checkRegistration({ displayName, email, password, again }) {
  const named = checkDisplayName(displayName);
  if (!named.ok) return { ok: false, error: named.error };
  const mail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return { ok: false, error: "Enter a valid email address." };
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password !== again) return { ok: false, error: "The two passwords do not match." };
  return { ok: true, email: mail, displayName: named.name };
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

/**
 * The name to show in the header: the display name saved in `profiles` (the player cannot edit the account's metadata and have it
 * show), else "Player" and four digits taken from the account id, so the same account always sees the same one. Never any part of an email.
 */
export function playerName(user, profileName) {
  if (!user) return "";
  const saved = typeof profileName === "string" ? profileName.trim() : "";
  if (saved) return saved;
  let n = 0;
  for (const ch of String(user.id || user.email || "")) n = (n * 31 + ch.charCodeAt(0)) % 9000;
  return `Player ${1000 + n}`;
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
 * The results panel (PlayBoard.jsx) invites a reader to register only on "signed-out".
 */
export function authCheckOutcome(error) {
  if (!error) return "ok";
  const status = Number(error.status);
  const text = `${error.name || ""} ${error.code || ""} ${error.message || ""}`.toLowerCase();
  if (text.includes("retryable") || status === 0 || status === 429 || status >= 500) return "unavailable";
  if (text.includes("session missing") || text.includes("sessionmissing") || status === 401 || status === 403) return "signed-out";
  if (/(session_not_found|bad_jwt|user_not_found|invalid jwt|jwt expired|refresh_token)/.test(text)) return "signed-out";
  if (status >= 400 && status < 500) return "signed-out";
  return "unavailable"; // an error we cannot read: never call a player signed out on a guess
}

/**
 * Read a /api/player reply (PP-65): { status, name, known } where status is "signed-in",
 * "signed-out" or "unavailable". Only an OK reply with `name: null` means signed
 * out. A 503, any other non-OK reply, an unreadable body or a thrown fetch means
 * the check failed, never "signed out". `doFetch` is a function that returns the fetch.
 */
export async function checkPlayer(doFetch) {
  const unavailable = { status: "unavailable", name: null, known: false };
  try {
    const response = await doFetch();
    if (!response || !response.ok) return unavailable;
    const data = await response.json();
    if (!data || typeof data !== "object") return unavailable;
    const known = data.known === true; // a missing value counts as not known (PP-147)
    if (typeof data.name === "string" && data.name) return { status: "signed-in", name: data.name, known };
    return data.name === null ? { status: "signed-out", name: null, known } : unavailable;
  } catch {
    return unavailable;
  }
}

/** The reset request's email: { ok: true, email } or { ok: false, error }. */
export function checkResetRequest(email) {
  const mail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return { ok: false, error: "Enter a valid email address." };
  return { ok: true, email: mail };
}

/**
 * What to tell someone after Supabase answered a reset request: "sent" or "not-sent".
 * Only an error an unknown address would cause too (Supabase unreachable: status 0; 502, 503, or Cloudflare's 520-523 and 525-530; the per-visitor request limit) may say "could not be sent".
 * 504 and 524 are timeouts: Supabase gives up on its own send after 10 seconds, and only a real account causes a send, so they get the normal reply (the library drops the error code on a 504).
 * Every other error (the 60-second wait between emails to one account, a failed send) only an existing account can cause, so it gets the normal "on its way" reply; the caller logs it.
 */
export function resetRequestOutcome(error) {
  if (!error) return "sent";
  const status = error.status;
  if (status === 0 || status === 502 || status === 503 || (status >= 520 && status <= 523) || (status >= 525 && status <= 530) || error.code === "over_request_rate_limit") return "not-sent";
  return "sent";
}

/** The brake on reset emails: null when allowed, else the plain message. `fromIp` is the count of recent requests. */
export function resetBrake({ fromIp }) {
  return fromIp >= MAX_RESETS_PER_IP ? TOO_MANY_RESETS_MESSAGE : null;
}

/** Which form /reset-password shows: "choose" when the address carries a recovery link, else "ask". */
export function resetStage({ token_hash, type }) {
  return typeof token_hash === "string" && token_hash.length > 0 && type === "recovery" ? "choose" : "ask";
}
