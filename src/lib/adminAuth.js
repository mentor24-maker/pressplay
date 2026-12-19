/**
 * PressPlay Today — the sign-in decision for /admin (PP-45).
 *
 * Replaces the shared ADMIN_SECRET password (PP-21). Staff sign in with their
 * own account through Supabase Auth. Until roles exist (PP-46), any signed-in
 * account counts as staff. `adminRefusal` decides, from plain values, whether
 * a request must be turned away:
 * - the Supabase settings missing: { kind: "not-connected" }, so the admin is
 *   never left open just because a setting was forgotten.
 * - no signed-in user: { kind: "sign-in" } (go to the login page).
 * - a signed-in user: null (let it run).
 *
 * Plain function, no `@/` imports, so `node --test` can load it.
 */
export const LOGIN_PATH = "/admin/login";
/** Where an invite link lands (PP-47). The only other admin address open without a session. */
export const REGISTER_PATH = "/admin/register";

/** Where a player account's staff offer lands (PP-60): the emailed link to accept a role, which also asks for a new password. */
export const ACCEPT_PATH = "/admin/accept";

/** Is this an admin address anyone may open without signing in: the login page, the invite landing page or the accept page? */
export function isOpenAdminPath(pathname) {
  if (typeof pathname !== "string") return false;
  return [LOGIN_PATH, REGISTER_PATH, ACCEPT_PATH].some((p) => pathname === p || pathname === p + "/");
}

export function adminRefusal({ url, anonKey, user }) {
  if (!url || !anonKey) return { kind: "not-connected" };
  if (!user || !user.id) return { kind: "sign-in" };
  return null;
}

/** Where to send someone after signing in: only an /admin address of this site, never the login page or another site. */
export function safeNext(next) {
  if (typeof next !== "string" || !/^\/admin(\/[A-Za-z0-9\-_/]*)?$/.test(next)) return "/admin";
  if (isOpenAdminPath(next) || next.startsWith(LOGIN_PATH + "/") || next.startsWith(REGISTER_PATH + "/") || next.startsWith(ACCEPT_PATH + "/")) return "/admin";
  return next;
}
