/** Counts this month's AI calls for the admin dashboard (PP-54). Plain function, no imports, so node --test can check it. */

/** Outcomes where the call ended in an error rather than a finished answer. */
export const ERROR_OUTCOMES = ["api_error", "no_answer", "write_failed", "invalid"];

/** Rows of `{ outcome }` in; `{ calls, overCap, errors }` out. An unknown outcome is a call and nothing else. */
export function summarizeSpend(rows) {
  const out = { calls: 0, overCap: 0, errors: 0 };
  for (const r of rows || []) {
    out.calls += 1;
    if (r?.outcome === "over_cap") out.overCap += 1;
    else if (ERROR_OUTCOMES.includes(r?.outcome)) out.errors += 1;
  }
  return out;
}
