/**
 * PP-66: when an admin query fails because a column or table is missing, the
 * live database is behind supabase/schema.sql. Say so plainly.
 */
export const SCHEMA_BEHIND_HINT =
  "The database is behind the code: run supabase/schema.sql in Supabase's SQL editor, then reload this page.";

/** 42703 = column does not exist, 42P01 = table does not exist (Postgres); PGRST205 = table not in the API's schema cache (what hosted Supabase answers for a missing table). */
const BEHIND_CODES = new Set(["42703", "42P01", "PGRST205"]);

/** The hint line for a Supabase error, or "" for any other error or none. */
export function schemaHint(error) {
  return error && BEHIND_CODES.has(String(error.code)) ? SCHEMA_BEHIND_HINT : "";
}
