/**
 * PressPlay Today — accounts hidden from every admin list (PP-145).
 *
 * Removing someone's staff access keeps their sign-in account. If they never
 * registered as a player, that account is then on neither the Users page (staff
 * only) nor the Players page (accounts with a profile only), and its email
 * cannot register again. These rules find such accounts and decide whether one
 * may be cleared.
 *
 * Plain functions, no `@/` imports, so `node --test` can load it.
 */
import { roleFor } from "./staffRole.js";

export const NOT_HIDDEN_MESSAGE = "That account is not a hidden one (it is staff, or a player, or it is gone), so it cannot be cleared here.";

/**
 * Is this account hidden: no staff row, no player profile, and not an admin through the STAFF_ADMIN_EMAILS setting?
 * A person who is also a player has a profile, so they are never hidden and never listed.
 */
export function isHiddenAccount({ account, hasProfile, staffIds, adminEmails }) {
  if (!account || !account.id || hasProfile) return false;
  if (staffIds instanceof Set && staffIds.has(account.id)) return false;
  // roleFor owns the listed-email rule: a listed admin email is staff through the setting, so it is not hidden.
  return roleFor({ user: account, row: null, adminEmails: Array.isArray(adminEmails) ? adminEmails : [] }) === null;
}

/**
 * The rows for the Users page's "Accounts with no access" list, oldest first.
 * `accounts` are Auth accounts, `profileIds` and `staffIds` are Sets of ids.
 */
export function buildHiddenAccounts({ accounts, profileIds, staffIds, adminEmails }) {
  // Without the profile and staff lists nobody can be told apart from a player, so list no one rather than everyone.
  if (!(profileIds instanceof Set) || !(staffIds instanceof Set)) return [];
  const profiles = profileIds;
  const rows = [];
  for (const account of accounts || []) {
    if (!isHiddenAccount({ account, hasProfile: profiles.has(account?.id), staffIds, adminEmails })) continue;
    rows.push({
      id: account.id,
      email: account.email || "(no email)",
      created: account.created_at || null,
      lastSignIn: account.last_sign_in_at || null,
    });
  }
  const time = (v) => (v ? Date.parse(v) || 0 : 0);
  return rows.sort((a, b) => time(a.created) - time(b.created));
}
