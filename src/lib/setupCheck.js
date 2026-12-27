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
