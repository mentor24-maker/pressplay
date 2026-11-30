/**
 * PressPlay Today — the password check for the /admin page (PP-21).
 *
 * Until real sign-in exists, /admin is shut behind one server-side setting,
 * ADMIN_SECRET. The browser sends it with its standard "Basic" password box:
 * any user name, password = ADMIN_SECRET. adminRefusal decides, before the
 * page runs, whether a request is refused:
 * - ADMIN_SECRET missing or empty: 503, naming the setting, so the page is
 *   never left open just because the setting was forgotten.
 * - Header missing, malformed or wrong password: 401 with a
 *   WWW-Authenticate header, so the browser shows its password box.
 * - Right password: null (let it run).
 *
 * The password is compared in constant time. The secret itself never
 * appears in a refusal.
 *
 * Plain function, no `@/` imports, so `node --test` can load it.
 */
export const ADMIN_REALM = 'Basic realm="PressPlay admin"';

const UNAUTHORIZED = {
  status: 401,
  body: "Password required.",
  headers: { "WWW-Authenticate": ADMIN_REALM },
};

export function adminRefusal(secret, authHeader) {
  if (!secret) {
    return { status: 503, body: "ADMIN_SECRET is not set: the admin page stays shut until it is.", headers: {} };
  }
  const password = basicPassword(authHeader);
  if (password === null || !sameText(password, secret)) return UNAUTHORIZED;
  return null;
}

/** The password half of an `Authorization: Basic <base64 user:pass>` header, or null. */
function basicPassword(header) {
  if (typeof header !== "string") return null;
  const m = /^Basic\s+([A-Za-z0-9+/]+={0,2})\s*$/i.exec(header);
  if (!m) return null;
  let decoded;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  return colon === -1 ? null : decoded.slice(colon + 1);
}

/**
 * Equal strings, in time that depends only on the guess's length, not on
 * how many characters match. The secret's length is folded in, never
 * returned early on.
 */
function sameText(guess, secret) {
  const a = new TextEncoder().encode(guess);
  const b = new TextEncoder().encode(secret);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i % (b.length || 1)] ?? 0);
  return diff === 0;
}
