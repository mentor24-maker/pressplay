/**
 * PressPlay Today — the password check for the cron addresses (PP-9).
 *
 * Vercel's timer sends CRON_SECRET as `Authorization: Bearer <secret>`.
 * cronRefusal decides, before anything runs, whether a request is refused:
 * - CRON_SECRET missing or empty: 503, with a reason naming the setting, so
 *   an address is never left open just because the setting was forgotten.
 * - CRON_SECRET set, header missing or wrong: 401 {"error":"unauthorized"}.
 * - Right header: null (let it run).
 *
 * Plain function, no `@/` imports, so `node --test` can load it.
 */
export function cronRefusal(secret, authHeader, why) {
  if (!secret) {
    return { status: 503, body: { error: `CRON_SECRET is not set: ${why}` } };
  }
  if (authHeader !== `Bearer ${secret}`) {
    return { status: 401, body: { error: "unauthorized" } };
  }
  return null;
}
