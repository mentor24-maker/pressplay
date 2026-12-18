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

export function adminRefusal({ url, anonKey, user }) {
  if (!url || !anonKey) return { kind: "not-connected" };
  if (!user || !user.id) return { kind: "sign-in" };
  return null;
}

/** Where to send someone after signing in: only an /admin address of this site, never the login page or another site. */
export function safeNext(next) {
  if (typeof next !== "string" || !/^\/admin(\/[A-Za-z0-9\-_/]*)?$/.test(next)) return "/admin";
  if (next === LOGIN_PATH || next.startsWith(LOGIN_PATH + "/")) return "/admin";
  return next;
}
