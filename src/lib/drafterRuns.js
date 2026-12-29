/**
 * PressPlay Today — a record of each daily game drafter run (PP-69).
 *
 * The timer route (/api/cron/drafters/<name>) writes one row per run so the
 * admin dashboard can show what each drafter did today without opening
 * Vercel's logs. Rows hold the drafter's name, the time, an outcome word, its
 * one-line report (counts, ids and dollars only, never story text) and the
 * first error line. Plain relative imports only, so `node --test` can load it.
 */
import { mountainMidnight } from "./mountainMidnight.js";
import { needNewsroom } from "./newsrooms.js";

/** The seven drafters, in the order the dashboard lists them (a test keeps this equal to DRAFTERS in drafterCron.js). */
export const DRAFTER_NAMES = ["local-quiz", "local-predict", "local-poll", "local-satire", "local-headline", "local-neighborhood", "daily-news-quiz"];

export const RETENTION_DAYS = 30;
const DAY_MS = 24 * 36e5;
const MAX_TEXT = 300;

/** First line of an error, cut short so one long message cannot fill the row. */
export function firstErrorLine(errors) {
  const first = String((errors || []).find((e) => e) ?? "").split("\n")[0].trim();
  return first.slice(0, MAX_TEXT);
}

/**
 * The row for one finished run of ONE newsroom's drafter, from runDrafter's answer ({ ok, capped, report, errors }).
 * `newsroomId` is required: a record that names no newsroom would land in the first one (PP-137).
 * Outcome: "ok" (ran, including "already drafted today" or "nothing to draft": the report says which),
 * "partial" (the points catch-up ran out of time and carries on next run, PP-109),
 * "capped" (stopped by the $10 monthly cap, no call made) or "failed".
 */
export function runRow(drafter, result, { newsroomId, now = Date.now() } = {}) {
  const r = result || {};
  const outcome = r.ok ? (r.partial ? "partial" : "ok") : r.capped ? "capped" : "failed";
  return {
    drafter,
    newsroom_id: needNewsroom(newsroomId),
    ran_at: new Date(now).toISOString(),
    outcome,
    summary: String(r.report ?? "").slice(0, MAX_TEXT),
    // A drafter that is switched off (no API key, no database) returns no errors, only its report: use that as the reason.
    error: outcome === "ok" ? null : firstErrorLine(r.errors) || String(r.report ?? "").split("\n")[0].trim().slice(0, MAX_TEXT) || null,
  };
}

/** The instant before which records are deleted. */
export const retentionCutoff = (now = Date.now()) => new Date(now - RETENTION_DAYS * DAY_MS).toISOString();

/** Write one newsroom's record, then delete the ones older than 30 days (all newsrooms'). Never throws; returns { error } only when something failed. */
export async function recordRun(supabase, drafter, result, { newsroomId, now = Date.now() } = {}) {
  const errors = [];
  try {
    const ins = await supabase.from("drafter_runs").insert(runRow(drafter, result, { newsroomId, now }));
    if (ins.error) errors.push(`could not record this run: ${ins.error.message}`);
  } catch (err) {
    errors.push(`could not record this run: ${err.message}`);
  }
  try {
    const del = await supabase.from("drafter_runs").delete().lt("ran_at", retentionCutoff(now));
    if (del.error) errors.push(`could not delete old run records: ${del.error.message}`);
  } catch (err) {
    errors.push(`could not delete old run records: ${err.message}`);
  }
  return errors.length ? { error: errors.join("; ") } : {};
}

/**
 * One line per drafter for the dashboard. `rows` are today's records; the newest per drafter wins.
 * A drafter with none has `ranAt: null` ("has not run today").
 */
export function latestPerDrafter(rows, names = DRAFTER_NAMES) {
  const newest = new Map();
  for (const r of rows || []) {
    const had = newest.get(r.drafter);
    if (!had || String(r.ran_at) > String(had.ran_at)) newest.set(r.drafter, r);
  }
  return names.map((name) => {
    const r = newest.get(name);
    return r
      ? { drafter: name, ranAt: r.ran_at, outcome: r.outcome, summary: r.summary || "", error: r.error || "" }
      : { drafter: name, ranAt: null, outcome: null, summary: "", error: "" };
  });
}

/** Plain wording for the outcome word. */
export function outcomeLabel(outcome, capUsd = 10) {
  if (outcome === "ok") return "ran";
  if (outcome === "partial") return "ran, more to do next run";
  if (outcome === "capped") return `skipped, the $${capUsd} monthly cap is reached`;
  if (outcome === "failed") return "FAILED";
  if (outcome == null) return "has not run today";
  return String(outcome);
}

/** Read today's records (since midnight Mountain) of ONE newsroom into dashboard lines. Never throws. */
export async function readDrafterRuns(supabase, newsroomId, now = new Date()) {
  try {
    needNewsroom(newsroomId);
    const { data, error } = await supabase.from("drafter_runs").select("drafter,ran_at,outcome,summary,error")
      .eq("newsroom_id", newsroomId).gte("ran_at", mountainMidnight(now)).order("ran_at", { ascending: false }).limit(200);
    if (error) return { error };
    return { lines: latestPerDrafter(data) };
  } catch (err) {
    return { error: { message: err.message } };
  }
}
