/**
 * PressPlay Today — the daily points catch-up (PP-109).
 *
 * Goes through every registered player who has saved an answer and pays what they
 * are owed, with the SAME function live play uses (awardPlayer in pointsEarned.js),
 * so the rules are written once. Answers saved before points existed are paid on
 * the first run; any award that failed in live play is paid within a day.
 *
 * - Safe to repeat and to run while people play: every award has a fixed key, so
 *   an award already given is skipped. A second run straight after pays nothing.
 * - It never takes points away, except where a result correction was left half done
 *   (awardPlayer finishes that, as it does in live play).
 * - Works in parts: it stops before the time limit, and the run's record says where
 *   to carry on (`next:<player id>`), which the next run reads.
 * - Report-only mode pays nothing and writes nothing; it counts what a real run
 *   would pay at that moment, by rule.
 * - A failed read stops the run and is recorded as failed, never as "nothing to pay".
 * - Only counts are written or printed: never a name, an email or a player id
 *   (the carry-on marker holds an id, but it is saved only in the private run record).
 *
 * Plain module, no `@/` imports, so `node --test` can load it.
 */
import { awardPlayer } from "./pointsEarned.js";
import { recordRun } from "./drafterRuns.js";
import { FIRST_NEWSROOM } from "./newsrooms.js";

/** The name its run records are filed under in `drafter_runs` (not one of the game drafters). It works for the whole site, so its records stay on the first newsroom (PP-137). */
export const CATCH_UP_NAME = "points-catch-up";
/** Stops starting new players after this long. Must stay below maxDuration (300 s) in the route. */
export const RUN_BUDGET_MS = 240_000;
const PAGE = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NEXT = /next:([0-9a-f-]{36})/;

/** The player id a record says to carry on after, or null. */
export function cursorOf(summary) {
  const m = NEXT.exec(String(summary ?? ""));
  return m && UUID.test(m[1]) ? m[1] : null;
}

/** What a run records when it could not read the last run: it knows nothing about the carry-on marker. */
export const UNREADABLE_PREFIX = "points catch-up: could not read the last run";
const RECENT = 10;

/**
 * The carry-on marker from the newest records, newest first. A record that only says "could not read the last run"
 * knows nothing about the marker, so it is skipped and the one before it is used (it must not wipe an earlier marker out).
 */
export function cursorFromRows(rows) {
  for (const r of rows || []) {
    if (String(r.summary ?? "").startsWith(UNREADABLE_PREFIX)) continue;
    return cursorOf(r.summary);
  }
  return null;
}

/** The newest records for the catch-up: { row (the newest, may be null), rows } or { error }. */
export async function readLastRun(supabase) {
  try {
    const { data, error } = await supabase.from("drafter_runs").select("drafter,ran_at,outcome,summary,error")
      .eq("drafter", CATCH_UP_NAME).order("ran_at", { ascending: false }).limit(RECENT);
    if (error) return { error: error.message };
    return { row: data?.[0] ?? null, rows: data ?? [] };
  } catch (err) {
    return { error: err.message };
  }
}

/** The next page of distinct registered players with answers, after `after` (ids ascending), as { players, last, more } or { error }. */
async function playersAfter(supabase, after) {
  let q = supabase.from("game_answers").select("player_id").not("player_id", "is", null);
  if (after) q = q.gt("player_id", after);
  const { data, error } = await q.order("player_id").limit(PAGE);
  if (error) return { error: error.message };
  const rows = data ?? [];
  const players = [...new Set(rows.map((r) => r.player_id))];
  return { players, more: rows.length === PAGE };
}

/** After this many players in a row fail, the run stops: the database is most likely down. */
export const MAX_FAILURES_IN_A_ROW = 5;

/**
 * Pays every player from `after` on (null = from the first), until `budgetMs` has passed.
 * Returns { ok, partial, next, players, awards, points, byRule, errors, failed } where `failed` is true for any read or
 * save that did not work. `report: true` pays nothing. `award` and `now` are for tests.
 * One player who cannot be paid is recorded and skipped, never a block on the players after them; the run is marked
 * failed at the end. `next` (the carry-on marker) is the last player dealt with, failed ones included, so a run that
 * stops early never starts again on the same player. A skipped player is tried again on the next full pass.
 */
export async function runCatchUp(supabase, { after = null, report = false, budgetMs = RUN_BUDGET_MS, award = awardPlayer, now = () => Date.now() } = {}) {
  const started = now();
  const out = { ok: true, partial: false, next: null, players: 0, awards: 0, points: 0, badges: 0, badgeFailures: 0, byRule: {}, errors: [], failed: false };
  // Any error, wherever it came from, makes the run a failure: it is never hidden behind "partial".
  const finish = () => { if (out.errors.length > 0) { out.ok = false; out.failed = true; } return out; };
  let cursor = after;
  let inARow = 0;
  // One sweep over the players after `from` (null = the first), up to and including `until` (null = the end of the list).
  // Returns true when the run must stop here (out of time, the database looks down, or a list could not be read).
  const sweep = async (from, until) => {
    let at = from;
    for (;;) {
      const page = await playersAfter(supabase, at);
      if (page.error) { out.errors.push(`could not list the players: ${page.error}`); out.next = cursor; return true; }
      for (const playerId of page.players) {
        if (until && playerId > until) return false;
        if (now() - started >= budgetMs) { out.partial = true; out.next = cursor; return true; }
        const r = await award(supabase, playerId, null, report ? { dryRun: true } : { tally: true });
        cursor = playerId;
        if (r.error) {
          out.errors.push(`a player's points could not be worked out: ${r.error}`);
          inARow += 1;
          if (inARow >= MAX_FAILURES_IN_A_ROW) { out.next = cursor; return true; }
          continue;
        }
        inARow = 0;
        out.players += 1;
        out.awards += r.added ?? 0;
        out.badges += r.badges ?? 0;
        if (r.badgeFailed) out.badgeFailures += 1; // logged where it failed; the next run tries again, so it never fails the run
        for (const [rule, t] of Object.entries(r.byRule ?? {})) {
          const sum = (out.byRule[rule] ||= { count: 0, points: 0 });
          sum.count += t.count; sum.points += t.points; out.points += t.points;
        }
        for (const e of r.errors ?? []) out.errors.push(e);
      }
      if (!page.more) return false;
      at = page.players[page.players.length - 1];
    }
  };
  try {
    // Second half of a run that carried on from a marker: the players before the marker were not reached last time
    // (a failed night stops at the marker), so go back to the first player and carry on up to the marker player.
    if (await sweep(after, null)) return finish();
    if (after && await sweep(null, after)) return finish();
  } catch (err) {
    out.errors.push(err?.message || String(err));
    out.next = cursor;
    return finish();
  }
  // Awards the rules could not make (a switched-off rule never gets here) are shown, not hidden.
  return finish();
}

/** The one-line report: counts only. A cut-short or failed run ends with `next:<id>` so the next run carries on there. */
export function reportLine(r, { report = false } = {}) {
  const rules = Object.entries(r.byRule).map(([k, t]) => `${k} ${t.count} (${t.points} pts)`).join(", ");
  const head = report
    ? `report only, nothing written: would pay ${r.points} points in ${r.awards} awards to ${r.players} players checked`
    : `${r.awards} awards (${r.points} points) paid, ${r.players} players checked`;
  const tail = r.partial && r.failed ? "; FAILED, and out of time: the next run carries on"
    : r.partial ? "; out of time, the next run carries on"
    : r.failed && r.next ? "; FAILED, the next run carries on"
    : r.failed ? "; FAILED, the next run starts again from the first player" : "";
  const where = !report && r.next && (r.partial || r.failed) ? ` next:${r.next}` : "";
  const by = rules ? ` [${rules}]` : "";
  const n = r.badges ?? 0;
  const badges = `, ${report ? "would give" : "gave"} ${n} ${n === 1 ? "badge" : "badges"}${r.badgeFailures ? ` (${r.badgeFailures} badge ${r.badgeFailures === 1 ? "check" : "checks"} failed, tried again next run)` : ""}`;
  return `${head}${by}${badges}${tail}${where}`;
}

/**
 * One whole run as the timer and the script make it: carry on from the last record, run, record.
 * `report: true` ignores the record, writes nothing and starts from the first player.
 * Returns { ok, partial, report, errors, ...counts, recordError? }; never throws.
 */
export async function catchUp(supabase, { report = false, budgetMs = RUN_BUDGET_MS, award, now } = {}) {
  if (!supabase) return { ok: false, failed: true, partial: false, report: "points catch-up: no database (the Supabase keys are not set)", errors: [] };
  let after = null;
  if (!report) {
    const last = await readLastRun(supabase);
    if (last.error) {
      // Say so on the dashboard. This record carries no marker and is skipped when the next run looks for one.
      const failure = { ok: false, failed: true, partial: false, report: UNREADABLE_PREFIX, errors: [last.error] };
      const rec = await recordRun(supabase, CATCH_UP_NAME, failure, { newsroomId: FIRST_NEWSROOM });
      return rec.error ? { ...failure, recordError: rec.error } : failure;
    }
    after = cursorFromRows(last.rows);
  }
  const r = await runCatchUp(supabase, { after, report, budgetMs, award, now });
  const line = reportLine(r, { report });
  const result = { ...r, report: line, errors: r.errors };
  if (report) return result;
  // The record is the only place the carry-on marker lives: fitReport trims the counts to fit, never the marker.
  const rec = await recordRun(supabase, CATCH_UP_NAME, { ok: r.ok, partial: r.partial, report: fitReport(line), errors: r.errors }, { newsroomId: FIRST_NEWSROOM });
  if (rec.error) return { ...result, ok: false, failed: true, recordError: rec.error };
  return result;
}

/** Keeps the whole line within the record's 300 characters without ever cutting the carry-on marker. */
export function fitReport(line, max = 300) {
  if (line.length <= max) return line;
  const m = / next:[0-9a-f-]{36}$/.exec(line);
  const marker = m ? m[0] : "";
  return `${line.slice(0, max - marker.length - 1)}…${marker}`;
}
