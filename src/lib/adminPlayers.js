/**
 * PressPlay Today — the admin Players page (PP-62).
 *
 * Players are accounts that have a `profiles` row and no staff role. Staff are
 * never listed here and never changed from here.
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */
import { roleFor } from "./staffRole.js";

export const BLOCK_FOR = "876000h"; // about 100 years: Supabase's way of saying "banned"
export const NOT_A_PLAYER_MESSAGE = "That account is not a registered player, so it cannot be changed here.";

/** Is this account blocked right now? (Supabase keeps a ban as a date it lasts until.) */
export function isBlocked(account, now = Date.now()) {
  const until = Date.parse(account?.banned_until || "");
  return !Number.isNaN(until) && until > now;
}

/** Is this account a registered player: it has a profile and no staff role (a staff row, or a listed admin email on a non-player account)? */
export function isPlayerAccount({ account, hasProfile, staffIds, adminEmails }) {
  if (!account || !account.id || !hasProfile) return false;
  if (staffIds instanceof Set && staffIds.has(account.id)) return false; // any staff row counts, whatever its role
  // roleFor owns the listed-email rule, including PP-60's exception: a self-registered player never becomes admin by email.
  return roleFor({ user: account, row: null, adminEmails: Array.isArray(adminEmails) ? adminEmails : [] }) === null;
}

/**
 * The rows for the page: players only, newest first, narrowed by `query`
 * (a name or email fragment, any capitals).
 * `accounts` are Auth accounts, `profiles` are { id, display_name, created_at }.
 */
export function buildPlayers({ accounts, profiles, staffIds, adminEmails, query = "", now = Date.now() }) {
  const byProfile = new Map((profiles || []).map((p) => [p.id, p]));
  const needle = String(query || "").trim().toLowerCase();
  const rows = [];
  for (const account of accounts || []) {
    const profile = byProfile.get(account?.id);
    if (!isPlayerAccount({ account, hasProfile: !!profile, staffIds, adminEmails })) continue;
    const row = {
      id: account.id,
      name: (profile.display_name || "").trim() || (account.email || "").split("@")[0],
      email: account.email || "",
      joined: profile.created_at || account.created_at || null,
      lastSignIn: account.last_sign_in_at || null,
      blocked: isBlocked(account, now),
    };
    if (needle && !row.name.toLowerCase().includes(needle) && !row.email.toLowerCase().includes(needle)) continue;
    rows.push(row);
  }
  const time = (v) => (v ? Date.parse(v) || 0 : 0);
  return rows.sort((a, b) => time(b.joined) - time(a.joined));
}

/** The action a form asked for, or null when it is not one we know. */
export function parseAction(value) {
  return ["block", "unblock", "remove"].includes(value) ? value : null;
}

/** Is this the Auth API's "no such user" answer (the only read-back error that proves a removal)? */
export function isUserNotFound(error) {
  return !!error && (error.status === 404 || error.code === "user_not_found");
}

/** Did the change stick? `account` is the Auth account read back after the change (null when it no longer exists). */
export function stuck(action, account, now = Date.now()) {
  if (action === "remove") return !account;
  if (!account) return false;
  return action === "block" ? isBlocked(account, now) : !isBlocked(account, now);
}

export function failureMessage(action) {
  const what = { block: "The player was not blocked", unblock: "The player was not unblocked", remove: "The player was not removed" }[action] || "The change did not happen";
  return `${what}: it could not be confirmed after the change. Check the list.`;
}

export function successMessage(action) {
  return { block: "Player blocked. They can no longer sign in.", unblock: "Player unblocked. They can sign in again.", remove: "Player removed." }[action] || "Done.";
}
