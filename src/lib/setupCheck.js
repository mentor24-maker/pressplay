/**
 * PP-73: which settings the games need are present on the live site. Names and
 * yes/no only: a value, or any part of it, is never returned.
 */
export const SETUP_KEYS = [
  { name: "ANTHROPIC_API_KEY", breaks: "drafters cannot write games: every drafter run is skipped." },
  { name: "SUPABASE_SERVICE_ROLE_KEY", breaks: "drafters cannot save games and admin pages cannot read players or spend." },
  { name: "NEXT_PUBLIC_SUPABASE_URL", breaks: "the site cannot reach the database: no game page or admin page loads." },
  { name: "CRON_SECRET", breaks: "the daily schedule refuses to run: no stories are fetched and no games are drafted." },
];

/** The tables the games need, read on the dashboard with a no-rows count. */
export const SETUP_TABLES = ["games", "plays", "ai_spend"];

/** One { name, set, breaks } per key; empty or spaces-only counts as missing. Never the value. */
export function checkSetup(env = {}) {
  return SETUP_KEYS.map(({ name, breaks }) => ({
    name,
    set: typeof env[name] === "string" && env[name].trim() !== "",
    breaks,
  }));
}

export const SIGNUP_TIMEOUT_MS = 5000;

/**
 * PP-123: is the Supabase switch "Allow new users to sign up" off? Reads the project's public settings address.
 * Returns { state: "off" } (only when `disable_signup` is exactly true), { state: "on" }, or { state: "unreadable", reason }.
 * The reason is plain words and never carries the key or any part of the answer. `fetchImpl` is for tests.
 */
export async function checkSignupSwitch({ url, anonKey, fetchImpl = globalThis.fetch, timeoutMs = SIGNUP_TIMEOUT_MS } = {}) {
  const unreadable = (reason) => ({ state: "unreadable", reason });
  if (typeof url !== "string" || url.trim() === "" || typeof anonKey !== "string" || anonKey.trim() === "") {
    return unreadable("the Supabase address or public key is not set");
  }
  let res;
  try {
    res = await fetchImpl(`${url.trim().replace(/\/+$/, "")}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    return unreadable(e?.name === "TimeoutError" || e?.name === "AbortError" ? `Supabase did not answer within ${timeoutMs / 1000} seconds` : "Supabase could not be reached");
  }
  if (!res || !res.ok) return unreadable(`Supabase answered with an error${res?.status ? ` (status ${res.status})` : ""}`);
  let body;
  try {
    body = await res.json();
  } catch {
    return unreadable("Supabase's answer could not be read");
  }
  if (body?.disable_signup === true) return { state: "off" };
  if (body?.disable_signup === false) return { state: "on" };
  return unreadable("Supabase's answer did not say whether sign-ups are off");
}
