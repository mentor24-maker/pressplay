/**
 * PressPlay Today — one timer address, every newsroom's own run (PP-137).
 *
 * Each newsroom gets its own morning drafts, and each run may take up to 270 of
 * the 300 seconds a request is allowed, so newsrooms cannot take turns inside
 * one run. Instead the timer's address runs the FIRST newsroom itself and sends
 * one request to the same address for each other newsroom (`?newsroom=<id>`),
 * so each has a full time limit of its own. With one newsroom no extra request
 * is sent and the morning runs exactly as before.
 *
 * Two safety rules:
 * - The request goes to the site's OWN address, worked out from the server's
 *   environment (`ownOrigin`), never from the incoming request, and CRON_SECRET
 *   is sent nowhere else.
 * - A newsroom whose run could not be started (no address, the request failed,
 *   the site refused it) is recorded as FAILED in `drafter_runs`, never left out
 *   quietly.
 *
 * Plain relative imports only, so `node --test` can load it.
 */
import { FIRST_NEWSROOM, needNewsroom } from "./newsrooms.js";

/** How long to wait for another newsroom's run: its route's 300 s limit, less a little. */
export const FOLLOW_UP_WAIT_MS = 295_000;

/** Every newsroom's number, first newsroom first: { ids } or { error }. Never throws. */
export async function newsroomIds(supabase) {
  try {
    const { data, error } = await supabase.from("newsrooms").select("id").order("id", { ascending: true });
    if (error) return { error: error.message };
    const ids = (data || []).map((r) => r.id).filter((id) => Number.isInteger(id) && id > 0);
    return { ids: [FIRST_NEWSROOM, ...ids.filter((id) => id !== FIRST_NEWSROOM)] };
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * The site's own address from the server's environment (Vercel sets both names), or null.
 * Never taken from a request header or the request's URL.
 */
export function ownOrigin(env = process.env) {
  const host = String(env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}` : null;
}

/** The newsroom a request names in `?newsroom=`: a whole number, null when absent, or { error } when it is not a number. */
export function requestedNewsroom(url) {
  const raw = new URL(url).searchParams.get("newsroom");
  if (raw === null) return null;
  return /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : { error: "the newsroom must be a whole number" };
}

/**
 * Run one drafter for every newsroom. Returns { results, ok }: one entry per newsroom, first first,
 * each { newsroomId, ok, ... } where a follow-up that did not start carries `started: false`.
 * - `runOne(newsroomId)`: run and record this newsroom's drafter here; resolves to { ok, report, ... }.
 * - `record(newsroomId, result)`: write a `drafter_runs` record (used only for a newsroom whose run did not start); resolves to { error? }.
 * - `fetchFn`: `fetch`, replaceable in tests.
 * Follow-up requests are sent BEFORE the first newsroom's own run starts, so they run side by side.
 */
export async function runAllNewsrooms({ drafter, supabase, secret, env = process.env, fetchFn = fetch, runOne, record, waitMs = FOLLOW_UP_WAIT_MS }) {
  const found = await newsroomIds(supabase);
  const failedToStart = async (newsroomId, why) => {
    const result = { ok: false, report: `${drafter}: not started for newsroom ${newsroomId} (${why})`, errors: [why] };
    const rec = await record(newsroomId, result);
    return { newsroomId, ...result, started: false, ...(rec?.error ? { recordError: rec.error } : {}) };
  };

  const others = found.error ? [] : found.ids.filter((id) => id !== FIRST_NEWSROOM);
  const origin = others.length ? ownOrigin(env) : null;
  const pending = others.map((id) => {
    if (!origin) return failedToStart(id, "the site's own address is not known, so the request could not be sent");
    return (async () => {
      try {
        const res = await fetchFn(`${origin}/api/cron/drafters/${encodeURIComponent(drafter)}?newsroom=${id}`, {
          headers: { authorization: `Bearer ${secret}` },
          signal: AbortSignal.timeout(waitMs),
          redirect: "error", // the secret must not follow a redirect to another address
        });
        let body = null;
        try { body = await res.json(); } catch { body = null; }
        // A run that started answers with its own report and has recorded itself; anything else did not start.
        if (!body || body.drafter !== drafter || typeof body.ok !== "boolean") return failedToStart(id, `the request was refused or did not answer properly (status ${res.status})`);
        return { newsroomId: id, ok: body.ok && res.ok, report: body.report, errors: body.errors || [], started: true, ...(body.recordError ? { recordError: body.recordError } : {}) };
      } catch (err) {
        return failedToStart(id, `the request failed: ${err.name}`);
      }
    })();
  });

  const first = await runOne(FIRST_NEWSROOM);
  const results = [{ newsroomId: FIRST_NEWSROOM, started: true, ...first }, ...(await Promise.all(pending))];
  if (found.error) results.push({ newsroomId: null, ok: false, started: false, report: `${drafter}: could not read the list of newsrooms`, errors: [found.error] });
  return { results, ok: results.every((r) => r.ok && !r.recordError) };
}

/** The newsroom a follow-up request names must exist; true when it does. */
export async function newsroomExists(supabase, id) {
  try {
    needNewsroom(id);
    const { data, error } = await supabase.from("newsrooms").select("id").eq("id", id).maybeSingle();
    return !error && !!data;
  } catch {
    return false;
  }
}
